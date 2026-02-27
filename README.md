## Progressive Overload Fitness Tracker

**High-performance fitness and body-composition tracker** focused on progressive overload and data-driven nutrition.  
Built as a full-stack demo: **FastAPI (Python) backend**, **MongoDB Atlas** database, and a **responsive HTML/CSS/JS frontend**, deployed to **AWS EC2** with **GitHub Actions CI/CD**.

### Features

- **Workout management**
  - Custom workout splits with reorderable exercises (drag-and-drop in the UI).
  - Active session checklist with **“last lift” memory** (shows previous weight/reps for each exercise).
  - Real-time set logging with PR-friendly top-set volume tracking.
  - Built-in **rest timer** that starts when you complete a set.
- **Nutrition & body tracking**
  - Biometric profile: height, current weight, goal weight, age, sex, activity level, goal (bulk/cut/maintain).
  - **Dynamic macro engine** using Mifflin–St Jeor + activity multiplier and goal adjustment.
  - Body weight log and macro targets update as new check-ins are added.
- **Analytics & visualization**
  - **Strength growth chart** per exercise (top-set volume over time).
  - **Bodyweight trend chart** with goal-tracking feel.
  - Progress photo gallery associated with your check-ins.
- **Kickstart onboarding wizard**
  - Goal-based questionnaire (bulk / cut / maintain).
  - Captures biometrics and activity level.
  - Generates a starter **split** and initial **macro targets**, with inline educational tooltips.
- **Technical polish**
  - JWT-based auth with secure password hashing.
  - Cloud DB via MongoDB Atlas.
  - Data export of workout history as CSV.
  - Deployed to AWS EC2 with GitHub Actions auto-deploy on push to `main`.

---

### Tech Stack

- **Backend**: Python, FastAPI, Uvicorn, Motor (async MongoDB driver), Pydantic, python-jose, passlib
- **Frontend**: HTML templates (Jinja2), vanilla JS, CSS (custom, responsive, dashboard-style)
- **Database**: MongoDB Atlas cluster
- **Auth**: JWT bearer tokens
- **Cloud**: AWS EC2 (Ubuntu instance)
- **CI/CD**: GitHub Actions + SSH deploy to EC2

---

### Project Structure

```text
fitnessApp/
  backend/
    app/
      __init__.py
      main.py          # FastAPI app, API routes, templates/static mount
      auth.py          # JWT auth helpers & dependency
      db.py            # MongoDB Atlas connection
      models.py        # Pydantic models & enums
    main.py            # Entry point: runs uvicorn in dev/prod
    frontend/
      templates/       # Jinja2 HTML templates (login, onboarding, dashboard)
      static/
        css/styles.css # Main UI styles
        js/app.js      # Frontend logic (auth, wizard, dashboard, charts, timer)
  deploy/
    deploy.sh          # Remote deployment script executed on EC2
  .github/
    workflows/
      deploy.yml       # CI/CD pipeline – auto-deploy on push to main
  requirements.txt
  .env.example
  .gitignore
  README.md
```

---

### 1. Local Development Setup

#### Prerequisites

- Python **3.11+**
- A **MongoDB Atlas** cluster (free tier is fine)
- Git

#### 1.1. Clone & install dependencies

```bash
git clone <YOUR_GITHUB_REPO_URL> fitnessApp
cd fitnessApp

python -m venv venv
# Windows (Powershell):
venv\Scripts\Activate.ps1
# or bash on Windows:
source venv/Scripts/activate

pip install -r requirements.txt
```

#### 1.2. Configure environment variables

Create a MongoDB Atlas cluster and connection string, then set up a `.env` file:

```bash
cp .env.example .env
```

Edit `.env`:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster-url>/fitness_app?retryWrites=true&w=majority
MONGODB_DB_NAME=fitness_app
SECRET_KEY=<generate-a-long-random-string>
```

> On Windows, you can edit `.env` with Notepad or VS Code.

#### 1.3. Run the dev server

```bash
cd backend
python main.py
```

The app will start on `http://127.0.0.1:8000`.

- Visit `http://127.0.0.1:8000/login` to register/login.
- After first login you’ll be redirected to `/onboarding` (Kickstart wizard).
- The main dashboard is at `/`.

---

### 2. Key Endpoints (high level)

- **Auth**
  - `POST /api/auth/register` – register and return access token.
  - `POST /api/auth/login` – login and return access token.
- **Profile & macros**
  - `PUT /api/profile` – update biometric profile & goal (used by macro engine).
  - `GET /api/profile` – fetch profile.
  - `GET /api/macros` – returns current calorie and macro targets based on latest weight.
- **Workouts**
  - `GET /api/exercises` – global exercise library (seeded with common barbell lifts).
  - `POST /api/splits` / `GET /api/splits` – create/list workout splits.
  - `PUT /api/splits/{split_id}/order` – reorder exercises within a split.
  - `POST /api/sessions` – log a training session with sets.
  - `GET /api/last-lift/{exercise_id}` – last set (weight x reps) for a specific exercise.
- **Bodyweight & analytics**
  - `POST /api/weight`, `GET /api/weight` – log and fetch bodyweight history.
  - `GET /api/analytics/strength` – strength growth chart data.
  - `GET /api/analytics/weight` – weight trend data.
- **Photos & export**
  - `POST /api/photos`, `GET /api/photos`, `GET /media/{photo_id}` – progress photo upload & gallery.
  - `GET /api/export/workouts` – export all workouts as CSV.

The frontend JS (`backend/frontend/static/js/app.js`) talks to these endpoints and renders:

- Charts (`Chart.js`) for strength and weight.
- Reorderable splits (drag-and-drop).
- “Last lift” hints next to each exercise in a session.
- Integrated rest timer and CSV export.

---

### 3. AWS EC2 Deployment (Manual First Deploy)

1. **Launch EC2 instance**
   - Choose Ubuntu (e.g., Ubuntu 22.04 LTS).
   - Create / use an SSH key pair.
   - In the **Security Group**, open:
     - Port **22** (SSH)
     - Port **8000** (app) – or map via Nginx/80 if you prefer.

2. **SSH into the instance**

```bash
ssh -i /path/to/key.pem ubuntu@<EC2_PUBLIC_DNS>
```

3. **Install system dependencies**

```bash
sudo apt update
sudo apt install -y git python3 python3-venv
```

4. **Clone the repo & set up app directory**

```bash
cd ~
git clone <YOUR_GITHUB_REPO_URL> fitnessApp
cd fitnessApp

python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

5. **Configure environment on EC2**

```bash
cp .env.example .env
nano .env   # paste your Atlas URI, DB name, SECRET_KEY
```

6. **Run the server (simple mode)**

```bash
cd backend
python main.py
```

Your app should now be reachable at:

- `http://<EC2_PUBLIC_DNS>:8000`

For production hardening, you’d typically add:

- A process manager (systemd, Supervisor) instead of `nohup`.
- Nginx reverse proxy on port 80/443, TLS, etc.

---

### 4. GitHub Actions CI/CD to EC2

This repo includes `.github/workflows/deploy.yml` and `deploy/deploy.sh`.

**Flow:**

1. On push to `main`, GitHub Actions:
   - Checks out the code.
   - Installs Python deps and runs a basic compile check.
   - SSHes into your EC2 instance.
2. On EC2, it:
   - Clones or updates the repo in `EC2_APP_DIR`.
   - Runs `deploy/deploy.sh`, which:
     - Pulls latest `main`.
     - Ensures a virtualenv exists and installs requirements.
     - Restarts the FastAPI app via `backend/main.py` (Uvicorn on port 8000).

#### 4.1. Configure GitHub secrets

In your GitHub repo settings (`Settings → Secrets and variables → Actions`), add:

- **`EC2_HOST`** – your EC2 public DNS or IP (e.g. `ec2-1-2-3-4.compute-1.amazonaws.com`)
- **`EC2_USER`** – usually `ubuntu` for Ubuntu images
- **`EC2_SSH_KEY`** – contents of your private SSH key (`.pem`); mark as secret
- **`EC2_PORT`** – `22` (optional; leave blank to default to 22)
- **`EC2_APP_DIR`** – absolute path on the instance where the app lives, e.g. `/home/ubuntu/fitnessApp`

> Ensure the same SSH key is associated with the EC2 instance and that the security group allows port 22 from GitHub Actions IPs (usually fine if 22 is open to 0.0.0.0/0 for demo purposes).

#### 4.2. First deployment with the pipeline

- Push your code to the `main` branch of GitHub.
- Go to the **Actions** tab and watch the `CI & Deploy to EC2` workflow.
- On success, the latest code will be running on your EC2 instance at:

```text
http://<EC2_PUBLIC_DNS>:8000
```

---

### 5. Git & GitHub Setup (local)

From the project root:

```bash
git init
git add .
git commit -m "Initial commit: progressive overload fitness tracker"
git branch -M main
git remote add origin git@github.com:<your-username>/<your-repo>.git
git push -u origin main
```

Once pushed, the GitHub Actions workflow will start deploying on every push to `main`.

---

### 6. Next Steps / Enhancements

- Replace simple `nohup`/script-based running with a **systemd service**.
- Put **Nginx + HTTPS (Let’s Encrypt)** in front of the app.
- Add more validations, tests, and richer analytics (e.g., per-muscle group volume).
- Add mobile PWA support so it feels like a native gym-floor app.

