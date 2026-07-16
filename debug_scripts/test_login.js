const sql = require('mssql');
const dbConfig = {
    user: 'sa', password: '123456', server: 'localhost', port: 1433, database: 'opc',
    options: { encrypt: false, trustServerCertificate: true }
};
async function test() {
    try {
        const pool = await sql.connect(dbConfig);
        const result = await pool.request()
            .input('user', sql.NVarChar, '8000000170')
            .input('pass', sql.NVarChar, '123')
            .query(`
                SELECT EmployeeID, EmployeeName, Role 
                FROM Employees 
                WHERE Username = @user AND Password = @pass
            `);
        console.log("Success", result.recordset);
    } catch (e) {
        console.log("SQL Error:", e.message);
    }
    process.exit();
}
test();
