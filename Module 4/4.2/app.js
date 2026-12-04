const express = require('express');
const mysql = require('mysql2');
const app = express();

const con = mysql.createConnection({
    host: "localhost",
    user: "root",
    password: "JFinner10",
    database: "mydb"
});

// Create the customer table on startup if it doesn't exist yet.
const createTable = `
    CREATE TABLE IF NOT EXISTS customer (
        customerid   INT AUTO_INCREMENT PRIMARY KEY,
        customername VARCHAR(50) NOT NULL,
        email        VARCHAR(100),
        phone        VARCHAR(20)
    )`;
con.query(createTable, (err) => {
    if (err) throw err;
    console.log("customer table ready");
});

// Lets Express read JSON request bodies into req.body.
app.use(express.json());

// Read all customers.
app.get('/api/customers', (req, res) => {
    con.query("SELECT * FROM customer", (err, result) => {
        if (err) return res.status(500).send(err.message);
        res.send(result);
    });
});

// Read one customer by id. The ? is filled in by mysql2.
app.get('/api/customers/:id', (req, res) => {
    con.query("SELECT * FROM customer WHERE customerid = ?", [req.params.id], (err, result) => {
        if (err) return res.status(500).send(err.message);
        if (result.length === 0) return res.status(404).send("Customer not found.");
        res.send(result[0]);
    });
});

// Create a customer. MySQL assigns the id.
app.post('/api/customers', (req, res) => {
    const { customername, email, phone } = req.body;
    if (!customername) return res.status(400).send("customername is required.");

    const sql = "INSERT INTO customer (customername, email, phone) VALUES (?, ?, ?)";
    con.query(sql, [customername, email, phone], (err, result) => {
        if (err) return res.status(500).send(err.message);
        res.status(201).send({ customerid: result.insertId, customername, email, phone });
    });
});

// Update a customer by id.
app.put('/api/customers/:id', (req, res) => {
    const { customername, email, phone } = req.body;
    if (!customername) return res.status(400).send("customername is required.");

    const sql = "UPDATE customer SET customername = ?, email = ?, phone = ? WHERE customerid = ?";
    con.query(sql, [customername, email, phone, req.params.id], (err, result) => {
        if (err) return res.status(500).send(err.message);
        if (result.affectedRows === 0) return res.status(404).send("Customer not found.");
        res.send({ customerid: Number(req.params.id), customername, email, phone });
    });
});

// Delete a customer by id.
app.delete('/api/customers/:id', (req, res) => {
    con.query("DELETE FROM customer WHERE customerid = ?", [req.params.id], (err, result) => {
        if (err) return res.status(500).send(err.message);
        if (result.affectedRows === 0) return res.status(404).send("Customer not found.");
        res.send("Customer deleted.");
    });
});

const port = process.env.PORT || 3067;
app.listen(port, () => console.log(`Listening on port ${port}...`));
