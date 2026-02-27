import os
from datetime import datetime
from pathlib import Path
from typing import List

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from fastapi import Request

from .auth import create_access_token, get_current_user, hash_password, verify_password
from .db import get_database
from .models import (
    Exercise,
    GoalType,
    MacroTargets,
    SessionCreate,
    StrengthPoint,
    Token,
    UserCreate,
    UserProfileUpdate,
    WeightLogCreate,
    WeightPoint,
    WorkoutSplitCreate,
)

from bson import ObjectId
import csv
import io
from math import ceil

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"

app = FastAPI(title="Progressive Overload Fitness Tracker")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

static_dir = FRONTEND_DIR / "static"
templates_dir = FRONTEND_DIR / "templates"

app.mount("/static", StaticFiles(directory=static_dir), name="static")
templates = Jinja2Templates(directory=str(templates_dir))


@app.get("/")
async def root(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


@app.get("/login")
async def login_page(request: Request):
    return templates.TemplateResponse("login.html", {"request": request})


@app.get("/onboarding")
async def onboarding_page(request: Request):
    return templates.TemplateResponse("onboarding.html", {"request": request})


def _activity_multiplier(level: str) -> float:
    return {
        "sedentary": 1.2,
        "light": 1.375,
        "moderate": 1.55,
        "active": 1.725,
        "very_active": 1.9,
    }.get(level, 1.2)


def _calculate_macros(profile, latest_weight_log) -> MacroTargets:
    if not profile or not latest_weight_log:
        raise HTTPException(status_code=400, detail="Profile and at least one weight log are required")

    weight = latest_weight_log["weight_kg"]
    height = profile.get("height_cm")
    age = profile.get("age")
    sex = profile.get("sex", "male")
    activity_level = profile.get("activity_level", "moderate")
    goal = profile.get("goal", "maintain")

    if not height or not age:
        raise HTTPException(status_code=400, detail="Height and age are required in profile")

    if sex == "male":
        bmr = 10 * weight + 6.25 * height - 5 * age + 5
    else:
        bmr = 10 * weight + 6.25 * height - 5 * age - 161

    tdee = bmr * _activity_multiplier(activity_level)

    if goal == GoalType.bulk:
        calories = tdee * 1.1
        protein_per_kg = 1.6
    elif goal == GoalType.cut:
        calories = tdee * 0.8
        protein_per_kg = 2.0
    else:
        calories = tdee
        protein_per_kg = 1.8

    protein_g = protein_per_kg * weight
    fats_g = 0.8 * weight
    remaining_calories = calories - (protein_g * 4 + fats_g * 9)
    carbs_g = max(0, remaining_calories / 4)

    return MacroTargets(
        calories=int(ceil(calories)),
        protein_g=int(ceil(protein_g)),
        carbs_g=int(ceil(carbs_g)),
        fats_g=int(ceil(fats_g)),
    )


@app.post("/api/auth/register", response_model=Token)
async def register(user: UserCreate):
    db = get_database()
    existing = await db.users.find_one({"email": user.email})
    if existing:
        raise HTTPException(status_code=400, detail="Email already registered")

    user_doc = {
        "_id": str(ObjectId()),
        "email": user.email,
        "name": user.name,
        "password_hash": hash_password(user.password),
        "profile": {},
    }
    await db.users.insert_one(user_doc)
    access_token = create_access_token({"sub": user_doc["_id"]})
    return Token(access_token=access_token)


@app.post("/api/auth/login", response_model=Token)
async def login(form_data: UserCreate):
    db = get_database()
    user = await db.users.find_one({"email": form_data.email})
    if not user or not verify_password(form_data.password, user["password_hash"]):
        raise HTTPException(status_code=400, detail="Incorrect email or password")
    access_token = create_access_token({"sub": user["_id"]})
    return Token(access_token=access_token)


@app.put("/api/profile")
async def update_profile(update: UserProfileUpdate, current_user=Depends(get_current_user)):
    db = get_database()
    profile = current_user.get("profile", {})
    profile.update({k: v for k, v in update.dict().items() if v is not None})
    await db.users.update_one({"_id": current_user["_id"]}, {"$set": {"profile": profile}})
    return {"profile": profile}


@app.get("/api/profile")
async def get_profile(current_user=Depends(get_current_user)):
    return {"profile": current_user.get("profile", {})}


@app.get("/api/exercises", response_model=List[Exercise])
async def get_exercises(current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.exercises.find({})
    exercises = []
    async for doc in cursor:
        exercises.append(
            Exercise(
                id=str(doc["_id"]),
                name=doc["name"],
                muscle_group=doc.get("muscle_group", ""),
            )
        )
    if not exercises:
        seed = [
            {"_id": str(ObjectId()), "name": "Barbell Squat", "muscle_group": "Legs"},
            {"_id": str(ObjectId()), "name": "Bench Press", "muscle_group": "Chest"},
            {"_id": str(ObjectId()), "name": "Deadlift", "muscle_group": "Back"},
            {"_id": str(ObjectId()), "name": "Overhead Press", "muscle_group": "Shoulders"},
            {"_id": str(ObjectId()), "name": "Bent-Over Row", "muscle_group": "Back"},
        ]
        await db.exercises.insert_many(seed)
        for doc in seed:
            exercises.append(
                Exercise(
                    id=str(doc["_id"]),
                    name=doc["name"],
                    muscle_group=doc.get("muscle_group", ""),
                )
            )
    return exercises


@app.post("/api/splits")
async def create_split(split: WorkoutSplitCreate, current_user=Depends(get_current_user)):
    db = get_database()
    split_doc = {
        "_id": str(ObjectId()),
        "user_id": current_user["_id"],
        "name": split.name,
        "exercises": [e.dict() for e in split.exercises],
    }
    await db.splits.insert_one(split_doc)
    return {"id": split_doc["_id"]}


@app.get("/api/splits")
async def list_splits(current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.splits.find({"user_id": current_user["_id"]})
    splits = []
    async for doc in cursor:
        splits.append(
            {
                "id": str(doc["_id"]),
                "name": doc["name"],
                "exercises": doc.get("exercises", []),
            }
        )
    return splits


@app.put("/api/splits/{split_id}/order")
async def update_split_order(split_id: str, split: WorkoutSplitCreate, current_user=Depends(get_current_user)):
    db = get_database()
    result = await db.splits.update_one(
        {"_id": split_id, "user_id": current_user["_id"]},
        {"$set": {"exercises": [e.dict() for e in split.exercises]}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Split not found")
    return {"status": "ok"}


@app.post("/api/sessions")
async def create_session(session: SessionCreate, current_user=Depends(get_current_user)):
    db = get_database()
    session_doc = {
        "_id": str(ObjectId()),
        "user_id": current_user["_id"],
        "split_id": session.split_id,
        "date": session.date,
        "sets": [s.dict() for s in session.sets],
    }
    await db.sessions.insert_one(session_doc)
    return {"id": session_doc["_id"]}


@app.get("/api/last-lift/{exercise_id}")
async def last_lift(exercise_id: str, current_user=Depends(get_current_user)):
    db = get_database()
    doc = await db.sessions.find_one(
        {"user_id": current_user["_id"], "sets.exercise_id": exercise_id},
        sort=[("date", -1)],
    )
    if not doc:
        return {"last_set": None}
    for s in reversed(doc["sets"]):
        if s["exercise_id"] == exercise_id:
            return {"last_set": s}
    return {"last_set": None}


@app.post("/api/weight")
async def log_weight(entry: WeightLogCreate, current_user=Depends(get_current_user)):
    db = get_database()
    log_doc = {
        "_id": str(ObjectId()),
        "user_id": current_user["_id"],
        "weight_kg": entry.weight_kg,
        "date": entry.date,
    }
    await db.weight_logs.insert_one(log_doc)
    return {"id": log_doc["_id"]}


@app.get("/api/weight", response_model=List[WeightPoint])
async def get_weight(current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.weight_logs.find({"user_id": current_user["_id"]}).sort("date", 1)
    points: List[WeightPoint] = []
    async for doc in cursor:
        points.append(
            WeightPoint(
                date=doc["date"],
                weight_kg=doc["weight_kg"],
            )
        )
    return points


@app.get("/api/macros", response_model=MacroTargets)
async def get_macros(current_user=Depends(get_current_user)):
    db = get_database()
    profile = current_user.get("profile", {})
    latest = await db.weight_logs.find_one({"user_id": current_user["_id"]}, sort=[("date", -1)])
    if not latest:
        raise HTTPException(status_code=400, detail="No weight logs yet")
    return _calculate_macros(profile, latest)


@app.get("/api/analytics/strength", response_model=List[StrengthPoint])
async def strength_growth(exercise_id: str, current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.sessions.find(
        {"user_id": current_user["_id"], "sets.exercise_id": exercise_id}
    ).sort("date", 1)
    points: List[StrengthPoint] = []
    async for doc in cursor:
        top_volume = 0.0
        for s in doc["sets"]:
            if s["exercise_id"] == exercise_id:
                volume = s["weight_kg"] * s["reps"]
                if volume > top_volume:
                    top_volume = volume
        points.append(StrengthPoint(date=doc["date"], top_set_volume=top_volume))
    return points


@app.get("/api/analytics/weight", response_model=List[WeightPoint])
async def weight_trend(current_user=Depends(get_current_user)):
    return await get_weight(current_user)


MEDIA_ROOT = BASE_DIR / "media" / "photos"
MEDIA_ROOT.mkdir(parents=True, exist_ok=True)


@app.post("/api/photos")
async def upload_photo(file: UploadFile = File(...), current_user=Depends(get_current_user)):
    if not file.content_type or not file.content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image uploads are allowed")

    user_dir = MEDIA_ROOT / current_user["_id"]
    user_dir.mkdir(parents=True, exist_ok=True)
    timestamp = datetime.utcnow().strftime("%Y%m%d%H%M%S")
    ext = os.path.splitext(file.filename)[1] or ".jpg"
    filename = f"{timestamp}{ext}"
    dest = user_dir / filename

    content = await file.read()
    with open(dest, "wb") as f:
        f.write(content)

    db = get_database()
    photo_doc = {
        "_id": str(ObjectId()),
        "user_id": current_user["_id"],
        "path": str(dest.relative_to(BASE_DIR)),
        "date": datetime.utcnow(),
    }
    await db.photos.insert_one(photo_doc)
    return {"id": photo_doc["_id"]}


@app.get("/api/photos")
async def list_photos(current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.photos.find({"user_id": current_user["_id"]}).sort("date", -1)
    photos = []
    async for doc in cursor:
        photos.append(
            {
                "id": str(doc["_id"]),
                "date": doc["date"],
                "url": f"/media/{doc['_id']}",
            }
        )
    return photos


@app.get("/media/{photo_id}")
async def serve_photo(photo_id: str, current_user=Depends(get_current_user)):
    db = get_database()
    doc = await db.photos.find_one({"_id": photo_id, "user_id": current_user["_id"]})
    if not doc:
        raise HTTPException(status_code=404, detail="Photo not found")
    path = BASE_DIR / doc["path"]
    if not path.exists():
        raise HTTPException(status_code=404, detail="File missing")
    return FileResponse(path)


@app.get("/api/export/workouts")
async def export_workouts_csv(current_user=Depends(get_current_user)):
    db = get_database()
    cursor = db.sessions.find({"user_id": current_user["_id"]}).sort("date", 1)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["date", "split_id", "exercise_id", "weight_kg", "reps"])
    async for doc in cursor:
        for s in doc["sets"]:
            writer.writerow(
                [
                    doc["date"].isoformat(),
                    doc["split_id"],
                    s["exercise_id"],
                    s["weight_kg"],
                    s["reps"],
                ]
            )
    output.seek(0)
    headers = {
        "Content-Disposition": 'attachment; filename="workouts.csv"'
    }
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers=headers)

