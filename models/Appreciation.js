const mongoose = require("mongoose");

const appreciationSchema = new mongoose.Schema({
    recipient: { type: String, required: true, index: true },     // real roll number
    doubt: { type: mongoose.Schema.Types.ObjectId, ref: "Doubt", required: true },
    answer: { type: mongoose.Schema.Types.ObjectId, default: null },
    type: { type: String, enum: ["question", "answer"], required: true },
    badge: { type: String, required: true },
    givenBy: { type: String, required: true },
    seen: { type: Boolean, default: false }
}, { timestamps: true });

// one badge per question or answer
appreciationSchema.index({ doubt: 1, answer: 1 }, { unique: true });

module.exports = mongoose.model("Appreciation", appreciationSchema);