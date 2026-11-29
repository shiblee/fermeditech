# Fermeditech

Full-stack project: **React (Vite)** frontend + **Node.js (Express + MongoDB)** backend.

## Folder Structure

```
fermeditech/
├── server/                     # Node.js backend
│   ├── src/
│   │   ├── config/db.js        # MongoDB connection
│   │   ├── controllers/userController.js
│   │   ├── routes/userRoutes.js
│   │   ├── models/User.js
│   │   ├── middleware/auth.js  # JWT auth (protect)
│   │   ├── app.js              # Express app
│   │   └── server.js           # Server start point
│   ├── .env
│   └── package.json
│
├── client/                     # React frontend (Vite)
│   ├── public/                 # Static files (favicon, images)
│   ├── src/
│   │   ├── components/Navbar.jsx
│   │   ├── pages/Home.jsx
│   │   ├── services/api.js     # Axios instance + API calls
│   │   ├── App.jsx
│   │   └── index.jsx
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
│
└── README.md
```

## Requirements

- Node.js 18+
- MongoDB (local ya MongoDB Atlas)

## Setup

### 1. Backend

```bash
cd server
npm install
# .env me MONGO_URI aur JWT_SECRET set karo
npm run dev        # http://localhost:5055
```

### 2. Frontend

```bash
cd client
npm install
npm run dev        # http://localhost:5173
```

## API Endpoints

| Method | Endpoint              | Auth | Description        |
|--------|-----------------------|------|--------------------|
| GET    | /api/health           | No   | Server health check |
| POST   | /api/users/register   | No   | Register new user  |
| POST   | /api/users/login      | No   | Login, returns JWT |
| GET    | /api/users/profile    | Yes  | Logged-in user     |
| GET    | /api/users            | Yes  | All users          |

Protected routes ke liye header bhejo: `Authorization: Bearer <token>`
