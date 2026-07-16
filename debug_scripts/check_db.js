const sql = require('mssql');
require('dotenv').config();

const dbConfig = {
    user: 'sa',
    password: '123456',
    server: 'localhost',
    port: 1433,
    database: 'opc',
    options: { encrypt: false, trustServerCertificate: true }
};

async function getDB() {
    try {
        const pool = await sql.connect(dbConfig);
        const tables = ['Orders', 'OrderDetails', 'Employees', 'Customers', 'Products'];
        for (const table of tables) {
            const res = await pool.query(`SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = '${table}'`);
            console.log(`[${table}]:`, res.recordset.map(r => r.COLUMN_NAME).join(', '));
        }
        process.exit(0);
    } catch(e) {
        console.error(e);
        process.exit(1);
    }
}
getDB();
