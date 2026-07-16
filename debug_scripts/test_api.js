const axios = require('axios');
async function run() {
    try {
        console.log("Testing with SALES headers...");
        const res1 = await axios.get('http://localhost:3000/api/dashboard', {
            headers: {
                'role': 'SALES',
                'employeeid': '8000000170'
            }
        });
        console.log("SALES TotalOrders:", res1.data.kpis.TotalOrders);
        console.log("SALES TotalRevenue:", res1.data.kpis.TotalRevenue);
        
        console.log("Testing with ADMIN headers...");
        const res2 = await axios.get('http://localhost:3000/api/dashboard', {
            headers: {
                'role': 'ADMIN',
                'employeeid': 'ADMIN_01'
            }
        });
        console.log("ADMIN TotalOrders:", res2.data.kpis.TotalOrders);
        
        console.log("Testing with NO headers...");
        const res3 = await axios.get('http://localhost:3000/api/dashboard');
        console.log("NO HEADERS:", res3.data);
    } catch(e) {
        if(e.response) {
            console.log("Error status:", e.response.status);
            console.log("Error data:", e.response.data);
        } else {
            console.error(e.message);
        }
    }
}
run();
