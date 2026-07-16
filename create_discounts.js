const sql = require('mssql');
require('dotenv').config({ path: '../.env' });
const dbConfig = {
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    server: process.env.DB_SERVER,
    port: parseInt(process.env.DB_PORT) || 1433,
    database: process.env.DB_NAME,
    options: { encrypt: false, trustServerCertificate: true }
};
async function run() {
    try {
        let pool = await sql.connect(dbConfig);
        await pool.request().query(`
            IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='Discounts' and xtype='U')
            CREATE TABLE Discounts (
                DiscountCode VARCHAR(50) PRIMARY KEY,
                DiscountName NVARCHAR(255),
                DiscountPercent FLOAT
            );
        `);
        await pool.request().query(`
            IF NOT EXISTS (SELECT 1 FROM Discounts WHERE DiscountCode = 'Z028')
            INSERT INTO Discounts (DiscountCode, DiscountName, DiscountPercent) VALUES ('Z028', N'Chiết khấu thanh toán sớm 2%', 2.0);
            IF NOT EXISTS (SELECT 1 FROM Discounts WHERE DiscountCode = '1007')
            INSERT INTO Discounts (DiscountCode, DiscountName, DiscountPercent) VALUES ('1007', N'Chiết khấu VIP 5%', 5.0);
            IF NOT EXISTS (SELECT 1 FROM Discounts WHERE DiscountCode = 'Z44')
            INSERT INTO Discounts (DiscountCode, DiscountName, DiscountPercent) VALUES ('Z44', N'Chiết khấu đại lý 10%', 10.0);
        `);
        console.log('Tạo bảng Discounts thành công!');
        process.exit(0);
    } catch (e) {
        console.error(e);
        process.exit(1);
    }
}
run();
