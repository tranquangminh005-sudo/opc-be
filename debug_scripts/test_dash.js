const axios = require('axios');
async function test() {
    try {
        const res = await axios.get('http://localhost:3000/api/dashboard', {
            headers: {
                role: 'ADMIN',
                employeeid: 'ADMIN_01'
            }
        });
        console.log("Success:", Object.keys(res.data));
        if (res.data.data) {
             console.log("KPI:", res.data.data.kpi);
        }
    } catch(e) {
        console.log("Error:", e.response ? e.response.data : e.message);
    }
}
test();
