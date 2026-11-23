const express = require("express");
const router = express.Router();
const { protect } = require("./auth");
const Doubt = require("../models/Doubt");
const User = require("../models/User");
const Appreciation = require("../models/Appreciation");
const generateAlias = require("../Utils/alias");

// Fields that hold a real roll number. They are never sent to the browser.
const REAL_ID_FIELDS = ["postedBy", "answeredBy", "userId", "studentId"];

const QUESTION_BADGES = ["curiosity-spark", "deep-thinker", "mind-bender"];
const ANSWER_BADGES = ["clear-explainer", "helpful-answer", "problem-solver"];

// =====================================
// HELPERS
// =====================================

async function getStudentWithAlias(userId) {
    const student = await User.findOne({ userId: userId });

    if (!student) {
        throw new Error("User account not found.");
    }

    if (!student.alias) {
        student.alias = await generateAlias();
        await student.save();
    }

    return student;
}

function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function facultyTeaches(user, course) {
    const subjects = (user.subjects || [])
        .map(s => String(s).trim().toLowerCase())
        .filter(Boolean);

    return subjects.includes(String(course || "").trim().toLowerCase());
}

// =====================================
// POST A DOUBT (students)
// =====================================

router.post("/", protect, async (req, res) => {
    try {

        if (req.user.role !== "student") {
            return res.status(403).json({
                message: "Only students can post doubts."
            });
        }

        const { course, courseCode, topic, title, description } = req.body;

        if (!course || !courseCode || !title || !description) {
            return res.status(400).json({
                message: "Please fill all required fields."
            });
        }

        const student = await getStudentWithAlias(req.user.userId);

        const doubt = await Doubt.create({
            course: String(course).trim(),
            courseCode: String(courseCode).trim(),
            topic: topic ? String(topic).trim() : "",
            title: String(title).trim(),
            description: String(description).trim(),

            postedBy: student.userId,           // real roll number (private)
            postedByAlias: student.alias,       // dummy roll number (public)

            className: req.user.className,
            section: req.user.section,
            answers: []
        });

        res.status(201).json({
            message: "Doubt posted successfully.",
            doubtId: doubt._id
        });

    } catch (error) {
        console.error("Post doubt error:", error);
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
                .map(subject => String(subject).trim())
                .filter(Boolean);

            if (assignedSubjects.length === 0) {
                return res.json([]);
            }

            // Case-insensitive exact subject matching.
            filter = {
                $or: assignedSubjects.map(subject => ({
                    course: {
                        $regex: "^" + escapeRegex(subject) + "$",
                        $options: "i"
                    }
                }))
            };

        } else {
            return res.status(403).json({ message: "Access denied." });
        }

        const doubts = await Doubt.find(filter)
            .sort({ createdAt: -1 })
            .lean();

        // Remove every real identity before sending to the browser.
        const safeDoubts = doubts.map(d => {

            const isMine =
                req.user.role === "student" &&
                d.postedBy === req.user.userId;

            const answers = (d.answers || []).map(a => {
                const cleanAnswer = { ...a };
                REAL_ID_FIELDS.forEach(f => delete cleanAnswer[f]);
                return cleanAnswer;
            });

            const cleanDoubt = { ...d, answers, isMine };
            REAL_ID_FIELDS.forEach(f => delete cleanDoubt[f]);

            return cleanDoubt;
        });

        res.json(safeDoubts);

    } catch (error) {
        console.error("Get doubts error:", error);
        res.status(500).json({
            message: "Server error: " + error.message
        });
    }
});

// =====================================
// STUDENT: MY APPRECIATION INBOX
// (kept above the /:id routes on purpose)
// =====================================

router.get("/appreciations/mine", protect, async (req, res) => {
    try {

        if (req.user.role !== "student") {
            return res.status(403).json({ message: "Students only." });
        }

        const items = await Appreciation.find({
            recipient: req.user.userId
        })
            .sort({ createdAt: -1 })
            .populate("doubt", "title")
            .lean();

        res.json(items.map(a => ({
            type: a.type,
            badge: a.badge,
            seen: a.seen,
            doubtTitle: a.doubt ? a.doubt.title : "",
            createdAt: a.createdAt
        })));

    } catch (error) {
        console.error("Appreciation inbox error:", error);
        res.status(500).json({ message: "Server error: " + error.message });
    }
});

router.post("/appreciations/seen", protect, async (req, res) => {
    try {

        await Appreciation.updateMany(
            { recipient: req.user.userId, seen: false },
            { seen: true }
        );

        res.json({ ok: true });

    } catch (error) {
        console.error("Appreciation seen error:", error);
        res.status(500).json({ message: "Server error: " + error.message });
    }
});

// =====================================
// POST AN ANSWER (students)
// =====================================

router.post("/:id/answers", protect, async (req, res) => {
    try {

        if (req.user.role !== "student") {
            return res.status(403).json({
                message: "Only students can answer doubts."
            });
        }

        const text = String(req.body.text || "").trim();

        if (!text) {
            return res.status(400).json({
                message: "Answer cannot be empty."
            });
        }

        const doubt = await Doubt.findById(req.params.id);

        if (!doubt) {
            return res.status(404).json({ message: "Doubt not found." });
        }

        const student = await getStudentWithAlias(req.user.userId);

        doubt.answers.push({
            text: text,
            likes: 0,
            answeredBy: student.userId,           // real roll number (private)
            answeredByAlias: student.alias        // dummy roll number (public)
        });

        await doubt.save();

        res.status(201).json({ message: "Answer posted successfully." });

    } catch (error) {
        console.error("Post answer error:", error);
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
            return res.status(404).json({ message: "Doubt not found." });
        }

        const answer = doubt.answers.id(req.params.answerId);

        if (!answer) {
            return res.status(404).json({ message: "Answer not found." });
        }

        answer.likes = (answer.likes || 0) + 1;

        await doubt.save();

        res.json({ likes: answer.likes });

    } catch (error) {
        console.error("Like error:", error);
        res.status(500).json({
            message: "Server error: " + error.message
        });
    }
});

// =====================================
// FACULTY: BADGE FOR A QUESTION
// =====================================

router.post("/:id/appreciate", protect, async (req, res) => {
    try {

        if (req.user.role !== "faculty") {
            return res.status(403).json({ message: "Faculty only." });
        }

        const { badge } = req.body;

        if (!QUESTION_BADGES.includes(badge)) {
            return res.status(400).json({ message: "Invalid badge." });
        }

        const doubt = await Doubt.findById(req.params.id);

        if (!doubt || !doubt.postedBy) {
            return res.status(404).json({ message: "Doubt not found." });
        }

        if (!facultyTeaches(req.user, doubt.course)) {
            return res.status(403).json({
                message: "This doubt is not in your assigned subjects."
            });
        }

        await Appreciation.create({
            recipient: doubt.postedBy,          // server finds the real student
            doubt: doubt._id,
            answer: null,
            type: "question",
            badge: badge,
            givenBy: req.user.userId
        });

        doubt.appreciation = { badge: badge, givenAt: new Date() };
        await doubt.save();

        await User.updateOne(
            { userId: doubt.postedBy },
            { $inc: { ["badges." + badge]: 1 } }
        );

        res.json({
            message: "Appreciation sent to " + (doubt.postedByAlias || "the student") + "."
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: "Already appreciated." });
        }
        console.error("Appreciate question error:", error);
        res.status(500).json({ message: "Server error: " + error.message });
    }
});

// =====================================
// FACULTY: BADGE FOR AN ANSWER
// =====================================

router.post("/:id/answers/:answerId/appreciate", protect, async (req, res) => {
    try {

        if (req.user.role !== "faculty") {
            return res.status(403).json({ message: "Faculty only." });
        }

        const { badge } = req.body;

        if (!ANSWER_BADGES.includes(badge)) {
            return res.status(400).json({ message: "Invalid badge." });
        }

        const doubt = await Doubt.findById(req.params.id);

        if (!doubt) {
            return res.status(404).json({ message: "Doubt not found." });
        }

        if (!facultyTeaches(req.user, doubt.course)) {
            return res.status(403).json({
                message: "This doubt is not in your assigned subjects."
            });
        }

        const answer = doubt.answers.id(req.params.answerId);

        if (!answer || !answer.answeredBy) {
            return res.status(404).json({ message: "Answer not found." });
        }

        await Appreciation.create({
            recipient: answer.answeredBy,       // server finds the real student
            doubt: doubt._id,
            answer: answer._id,
            type: "answer",
            badge: badge,
            givenBy: req.user.userId
        });

        answer.appreciation = { badge: badge, givenAt: new Date() };
        await doubt.save();

        await User.updateOne(
            { userId: answer.answeredBy },
            { $inc: { ["badges." + badge]: 1 } }
        );

        res.json({
            message: "Appreciation sent to " + (answer.answeredByAlias || "the student") + "."
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({ message: "Already appreciated." });
        }
        console.error("Appreciate answer error:", error);
        res.status(500).json({ message: "Server error: " + error.message });
    }
});

module.exports = router;