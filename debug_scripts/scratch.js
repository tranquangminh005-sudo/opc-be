const sql = require('mssql');
async function run() {
    try {
        const pool = await sql.connect({
            user: 'sa', password: '123456', server: 'localhost', database: 'opc',
            options: { encrypt: false, trustServerCertificate: true }
        });
        const result = await pool.request().query("SELECT * FROM Employees WHERE Username = '8000000170' OR EmployeeID = '8000000170'");
        console.log(result.recordset);
        
        // Also let's check how many total orders we have to see if filtering worked
        const orders = await pool.request().query("SELECT COUNT(*) as c FROM Orders");
        console.log("Total Orders:", orders.recordset[0].c);
        
        const empOrders = await pool.request().query("SELECT COUNT(*) as c FROM Orders WHERE EmployeeID = '8000000170'");
        console.log("Orders for 8000000170:", empOrders.recordset[0].c);
    } catch (e) {
        console.error(e);
    } finally {
        process.exit();
    }
}
run();
