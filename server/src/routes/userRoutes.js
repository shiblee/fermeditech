const express = require("express");
const { registerUser, loginUser, getProfile, getUsers } = require("../controllers/userController");
const { protect } = require("../middleware/auth");

const router = express.Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.get("/profile", protect, getProfile);
router.get("/", protect, getUsers);

module.exports = router;
