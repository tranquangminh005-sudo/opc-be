const logger = require('./logger'); // Bảo vệ mượn quyển sổ

// 1. Bảo vệ Ghi Sổ Siêu Cấp (Ghi cả Khách hỏi gì + AI trả lời gì)
const kiemTraVaGhiSo = (req, res, next) => {
    // A. Lấy thông tin khách đi vào
    const role = req.headers['role'] || (req.body && req.body.role) || 'Vô danh';
    const empId = req.headers['employeeid'] || (req.body && req.body.employeeId) || '';
    
    let noiDungVao = "";
    if (req.body && req.body.message) {
        noiDungVao = `👉 người dùng: "${req.body.message}"`;
    }

    // B. Ghi sổ lúc ĐI VÀO
    logger.info(`[VÀO] ${req.method} ${req.url} - Thẻ: [${role}] ${empId} ${noiDungVao}`);

    // C. TUYỆT CHIÊU ĐÁNH CHẶN LÚC ĐI RA
    const hamTraVeGoc = res.json; // Giữ lại kỹ năng trả hàng gốc của Server
    res.json = function (data) {
        // Nếu đây là luồng Chat và có câu trả lời từ AI
        if (req.url.includes('/api/chat') && data && data.reply) {
            // Rút gọn câu trả lời (lấy 100 chữ cái đầu) để sổ log đỡ bị tràn
            let cauTraLoi = data.reply.substring(0, 100).replace(/\n/g, ' '); 
            logger.info(`[RA] Phản hồi Chat cho [${role}] ${empId} 👉 AI: "${cauTraLoi}..."`);
        }
        
        // Trả hàng về cho giao diện Web như bình thường
        hamTraVeGoc.apply(res, arguments); 
    };

    next(); // Cho phép đi vào Tòa nhà server.js
};
// 2. Bảo vệ Vũ Trang (Chỉ ADMIN được qua, chặn đứng SALES nếu dám xóa đơn)
const batBuocLaAdmin = (req, res, next) => {
    const role = req.headers['role'];
    if (role === 'ADMIN') {
        next(); // Kính chào ADMIN, mời sếp vào trong!
    } else {
        // ĐUỔI CỔ! Không gọi hàm next()
        logger.error(`BÁO ĐỘNG: Kẻ xâm nhập [${role}] cố gắng chui vào phòng ADMIN!`);
        return res.status(403).json({ success: false, message: "Khu vực cấm! Chỉ Admin mới được vào." });
    }
};

module.exports = { kiemTraVaGhiSo, batBuocLaAdmin };