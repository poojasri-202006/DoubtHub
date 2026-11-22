
const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");

const Doubt = require("../models/Doubt");
const User = require("../models/User");

const router = express.Router();


// =====================================
// AUTHENTICATION MIDDLEWARE
// =====================================

async function protect(req, res, next) {
    try {
        const header = req.headers.authorization || "";

        if (!header.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Please sign in again."
            });
        }

        const token = header.split(" ")[1];

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        req.user = await User.findById(decoded.id);

        if (!req.user || req.user.role !== decoded.role) {
            return res.status(401).json({
                message: "Invalid authentication."
            });
        }

        if (req.user.mustChangePassword) {
            return res.status(403).json({
                message: "Please change your temporary password first.",
                mustChangePassword: true
            });
        }

        next();

    } catch (error) {
        return res.status(401).json({
            message: "Please sign in again."
        });
    }
}


// =====================================
// POST A NEW DOUBT
// =====================================

router.post("/", protect, async (req, res) => {
    try {

        if (req.user.role !== "student") {
            return res.status(403).json({
                message: "Only students can post doubts."
            });
        }

        const {
            course,
            courseCode,
            topic,
            title,
            description
        } = req.body;

        if (!course || !courseCode || !title || !description) {
            return res.status(400).json({
                message: "Please fill all required fields."
            });
        }

        const doubt = await Doubt.create({

            course: course.trim(),
            courseCode: courseCode.trim(),
            topic: topic ? topic.trim() : "",
            title: title.trim(),
            description: description.trim(),

            postedBy: req.user.userId,
            className: req.user.className,
            section: req.user.section

        });

        res.status(201).json({
            message: "Doubt posted successfully!",
            doubt
        });

    } catch (error) {

        console.log("Post doubt error:", error);

        res.status(500).json({
            message: "Server error: " + error.message
        });

    }
});


// =====================================
// GET DOUBTS
// =====================================

router.get("/", protect, async (req, res) => {
    try {

        let filter = {};

        if (req.user.role === "student") {

            // Students see doubts from their own class.

            filter = {
                className: req.user.className,
                section: req.user.section
            };

        } else if (req.user.role === "faculty") {

            // Faculty see doubts from their assigned subjects.

            const assignedSubjects = (req.user.subjects || [])
                .map(subject => subject.trim())
                .filter(Boolean);

            console.log("Faculty:", req.user.userId);
            console.log("Assigned subjects:", assignedSubjects);

            if (assignedSubjects.length === 0) {
                return res.json([]);
            }

            // Case-insensitive exact subject matching.

            filter = {
                $or: assignedSubjects.map(subject => ({
                    course: {
                        $regex: "^" + subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "$",
                        $options: "i"
                    }
                }))
            };

        } else if (req.user.role === "admin") {

            // Admin can see all doubts.

            filter = {};

        } else {

            return res.status(403).json({
                message: "Access denied."
            });

        }

        const doubts = await Doubt.find(filter)
            .sort({ createdAt: -1 })
            .lean();

        console.log("Doubts found:", doubts.length);

        // Hide student identity from the response.

        doubts.forEach(doubt => {

            delete doubt.postedBy;

            (doubt.answers || []).forEach(answer => {
                delete answer.likedBy;
            });

        });

        res.status(200).json(doubts);

    } catch (error) {

        console.log("Get doubts error:", error);

        res.status(500).json({
            message: "Server error: " + error.message
        });

    }
});


// =====================================
// FACULTY APPRECIATION BADGE
// =====================================

router.post("/:id/appreciation", protect, async (req, res) => {
    try {

        if (req.user.role !== "faculty") {
            return res.status(403).json({
                message: "Only faculty can award appreciation badges."
            });
        }

        if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
            return res.status(400).json({
                message: "Invalid doubt ID."
            });
        }

        const { badge } = req.body;

        const validBadges = [
            "curiosity-spark",
            "deep-thinker",
            "mind-bender"
        ];

        if (!validBadges.includes(badge)) {
            return res.status(400).json({
                message: "Invalid appreciation badge."
            });
        }

        const doubt = await Doubt.findById(req.params.id);

        if (!doubt) {
            return res.status(404).json({
                message: "Doubt not found."
            });
        }

        const assignedSubjects = (req.user.subjects || [])
            .map(subject => subject.trim().toLowerCase());

        if (!assignedSubjects.includes(doubt.course.trim().toLowerCase())) {
            return res.status(403).json({
                message: "You are not assigned to this subject."
            });
        }

        if (doubt.appreciation) {
            return res.status(400).json({
                message: "This question already has an appreciation badge."
            });
        }

        const student = await User.findOne({
            role: "student",
            userId: doubt.postedBy,
            className: doubt.className,
            section: doubt.section
        });

        if (!student) {
            return res.status(404).json({
                message: "Student account not found."
            });
        }

        doubt.appreciation = {
            badge: badge,
            awardedBy: req.user._id,
            awardedAt: new Date()
        };

        await doubt.save();

        res.status(200).json({
            message: "Appreciation badge awarded successfully!",
            badge: doubt.appreciation.badge
        });

    } catch (error) {

        console.log("Appreciation error:", error);

        res.status(500).json({
            message: "Server error: " + error.message
        });

    }
});


// =====================================
// LIKE AN ANSWER
// =====================================

router.post("/:id/answers/:answerId/like", protect, async (req, res) => {
    try {

        const doubt = await Doubt.findById(req.params.id);

        if (!doubt) {
            return res.status(404).json({
                message: "Doubt not found."
            });
        }

        const answer = doubt.answers.id(req.params.answerId);

        if (!answer) {
            return res.status(404).json({
                message: "Answer not found."
            });
        }

        if (answer.likedBy.includes(req.user.userId)) {
            return res.status(400).json({
                message: "You already liked this."
            });
        }

        answer.likedBy.push(req.user.userId);
        answer.likes += 1;

        await doubt.save();

        res.json({
            likes: answer.likes
        });

    } catch (error) {

        console.log("Like error:", error);

        res.status(500).json({
            message: "Server error: " + error.message
        });

    }
});


module.exports = router;
