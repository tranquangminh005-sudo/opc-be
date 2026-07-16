const axios = require('axios');
async function run() {
    const res = await axios.get('http://localhost:3000/api/dashboard', { headers: { role: 'SALES', employeeid: '8000000170' }});
    console.log("SALES TotalOrders:", res.data.kpis.TotalOrders);
}
run();
