const axios = require('axios');
async function test() {
    try {
        const res = await axios.get('http://localhost:3000/api/dashboard', { headers: { role: 'SALES', employeeid: '8000000170' }});
        console.log("Success:", res.data.kpis);
    } catch(e) {
        console.log("Error status:", e.response ? e.response.status : e.message);
        console.log("Error data:", e.response ? e.response.data : "");
    }
    process.exit();
}
test();
