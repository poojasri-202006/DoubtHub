
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    role: {
        type: String,
        enum: ["student", "faculty", "admin"],
        required: true
    },

    userId: {
        type: String,
        required: true,
        trim: true
    },

    fullName: {
        type: String,
        required: true,
        trim: true
    },

    email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true
    },

    password: {
        type: String,
        required: true
    },

    mustChangePassword: {
        type: Boolean,
        default: false
    },

    className: String,
    section: String,
    subjects: [String], 
 alias:  { type: String, unique: true, sparse: true },
    badges: { type: Map, of: Number, default: {} }},{ timestamps: true });

userSchema.index({ role: 1, userId: 1 }, { unique: true });

module.exports = mongoose.model("User", userSchema);
