const axios = require('axios');
async function run() {
    try {
        console.log("Testing search API...");
        const res = await axios.get('http://localhost:3000/api/search?q=a', {
            headers: {
                'role': 'SALES',
                'employeeid': '8000000170'
            }
        });
        console.log(res.data.results.length);
    } catch(e) {
        console.error(e.response ? e.response.data : e.message);
    }
}
run();
