const crypto = require("crypto");
const User = require("../models/User");   // adapt: your User model path

module.exports = async function generateAlias() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    for (let i = 0; i < 10; i++) {
        let code = "";
        for (let j = 0; j < 5; j++) code += chars[crypto.randomInt(chars.length)];
        const alias = "DH-" + code;
        if (!(await User.exists({ alias }))) return alias;
    }
    throw new Error("Could not generate alias");
};
const User = require("../models/User");   // adapt path

module.exports = async function getCurrentUser(req) {
    const p = req.user || {};
    if (p.id || p._id) return User.findById(p.id || p._id);
    return User.findOne({ userId: p.userId });
};