from datetime import datetime
from enum import Enum
from typing import List, Optional

from pydantic import BaseModel, EmailStr, Field


class GoalType(str, Enum):
    bulk = "bulk"
    cut = "cut"
    maintain = "maintain"


class ActivityLevel(str, Enum):
    sedentary = "sedentary"
    light = "light"
    moderate = "moderate"
    active = "active"
    very_active = "very_active"


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserCreate(BaseModel):
    email: EmailStr
    password: str
    name: str


class UserProfileUpdate(BaseModel):
    height_cm: Optional[float] = None
    current_weight_kg: Optional[float] = None
    goal_weight_kg: Optional[float] = None
    age: Optional[int] = None
    sex: Optional[str] = Field(default=None, regex="^(male|female)$")
    activity_level: Optional[ActivityLevel] = None
    goal: Optional[GoalType] = None


class Exercise(BaseModel):
    id: str
    name: str
    muscle_group: str


class SplitExercise(BaseModel):
    exercise_id: str
    order: int


class WorkoutSplitCreate(BaseModel):
    name: str
    exercises: List[SplitExercise]


class WorkoutSplit(BaseModel):
    id: str
    name: str
    exercises: List[SplitExercise]


class SetRecord(BaseModel):
    exercise_id: str
    weight_kg: float
    reps: int


class SessionCreate(BaseModel):
    split_id: str
    date: datetime
    sets: List[SetRecord]


class WeightLogCreate(BaseModel):
    weight_kg: float
    date: datetime


class MacroTargets(BaseModel):
    calories: int
    protein_g: int
    carbs_g: int
    fats_g: int


class StrengthPoint(BaseModel):
    date: datetime
    top_set_volume: float


class WeightPoint(BaseModel):
    date: datetime
    weight_kg: float

