const mongoose = require("mongoose");

const answerSchema = new mongoose.Schema({
    text: { type: String, required: true },
    likes: { type: Number, default: 0 },
    answeredBy: String,                                  // real roll number (private)
    answeredByAlias: { type: String, default: "Anonymous" },
    appreciation: { badge: String, givenAt: Date }
}, { timestamps: true });

const doubtSchema = new mongoose.Schema({
    course: { type: String, required: true },
    courseCode: { type: String, required: true },
    topic: { type: String, default: "" },
    title: { type: String, required: true },
    description: { type: String, required: true },

    postedBy: String,                                    // real roll number (private)
    postedByAlias: { type: String, default: "Anonymous" },
    appreciation: { badge: String, givenAt: Date },

    className: String,
    section: String,
    answers: [answerSchema]
}, { timestamps: true });

module.exports = mongoose.model("Doubt", doubtSchema);