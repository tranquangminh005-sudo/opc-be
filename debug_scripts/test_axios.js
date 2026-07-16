const axios = require('axios');
async function run() {
    try {
        const res = await axios.get('http://localhost:3001/api/dashboard', {
            headers: {
                'role': 'SALES',
                'employeeid': '8000000170'
            }
        });
        console.log(res.data);
    } catch(e) {
        console.error(e.message);
    }
}
run();
