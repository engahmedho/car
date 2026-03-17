const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const path = require('path');
const db = require('./db');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3001;
const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Multer configuration for file uploads
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, path.join(__dirname, 'uploads'));
    },
    filename: (req, file, cb) => {
        cb(null, Date.now() + '-' + file.originalname);
    }
});

const upload = multer({ 
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        const allowedTypes = /jpeg|jpg|png|pdf/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = allowedTypes.test(file.mimetype);
        if (extname && mimetype) {
            return cb(null, true);
        }
        cb(new Error('Only images and PDFs are allowed'));
    }
});

// Authentication middleware
const authenticateToken = (req, res, next) => {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1];
    
    if (!token) {
        return res.status(401).json({ error: 'Access denied' });
    }
    
    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) {
            return res.status(403).json({ error: 'Invalid token' });
        }
        req.user = user;
        next();
    });
};

// Admin middleware
const requireAdmin = (req, res, next) => {
    if (req.user.role !== 'Admin') {
        return res.status(403).json({ error: 'Admin access required' });
    }
    next();
};

// ==================== AUTH ROUTES ====================

// Register
app.post('/api/auth/register', upload.fields([
    { name: 'id_image', maxCount: 1 },
    { name: 'license_image', maxCount: 1 }
]), async (req, res) => {
    try {
        const { email, password, full_name, age, national_id_number, license_number } = req.body;
        
        // Check if user exists
        const userCheck = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        if (userCheck.rows.length > 0) {
            return res.status(400).json({ error: 'Email already registered' });
        }
        
        // Hash password
        const salt = await bcrypt.genSalt(10);
        const password_hash = await bcrypt.hash(password, salt);
        
        // Get file paths
        const id_image_url = req.files['id_image'] ? `/uploads/${req.files['id_image'][0].filename}` : null;
        const license_image_url = req.files['license_image'] ? `/uploads/${req.files['license_image'][0].filename}` : null;
        
        // Insert user
        const result = await db.query(
            `INSERT INTO users (email, password_hash, full_name, age, national_id_number, license_number, id_image_url, license_image_url)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, email, role, full_name`,
            [email, password_hash, full_name, age, national_id_number, license_number, id_image_url, license_image_url]
        );
        
        const token = jwt.sign(
            { id: result.rows[0].id, email, role: 'Customer' },
            JWT_SECRET,
            { expiresIn: '24h' }
        );
        
        res.status(201).json({
            message: 'User registered successfully',
            user: result.rows[0],
            token
        });
    } catch (error) {
        console.error('Registration error:', error);
        res.status(500).json({ error: 'Registration failed' });
    }
});

// Login
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        
        const result = await db.query('SELECT * FROM users WHERE email = $1', [email]);
        if (result.rows.length === 0) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const user = result.rows[0];
        const validPassword = await bcrypt.compare(password, user.password_hash);
        
        if (!validPassword) {
            return res.status(401).json({ error: 'Invalid credentials' });
        }
        
        const token = jwt.sign(
            { id: user.id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: '24h' }
        );
        
        res.json({
            message: 'Login successful',
            user: {
                id: user.id,
                email: user.email,
                role: user.role,
                full_name: user.full_name
            },
            token
        });
    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ error: 'Login failed' });
    }
});

// ==================== CAR ROUTES ====================

// Get all cars with filters
app.get('/api/cars', async (req, res) => {
    try {
        const { size, seats, min_price, max_price, availability, brand } = req.query;
        
        let query = 'SELECT * FROM cars WHERE 1=1';
        const params = [];
        let paramIndex = 1;
        
        if (size) {
            query += ` AND size = $${paramIndex++}`;
            params.push(size);
        }
        
        if (seats) {
            query += ` AND seats = $${paramIndex++}`;
            params.push(seats);
        }
        
        if (min_price) {
            query += ` AND daily_price >= $${paramIndex++}`;
            params.push(min_price);
        }
        
        if (max_price) {
            query += ` AND daily_price <= $${paramIndex++}`;
            params.push(max_price);
        }
        
        if (availability) {
            query += ` AND status = $${paramIndex++}`;
            params.push(availability);
        }
        
        if (brand) {
            query += ` AND brand ILIKE $${paramIndex++}`;
            params.push(`%${brand}%`);
        }
        
        query += ' ORDER BY brand, model';
        
        const result = await db.query(query, params);
        res.json(result.rows);
    } catch (error) {
        console.error('Get cars error:', error);
        res.status(500).json({ error: 'Failed to fetch cars' });
    }
});

// Get car by ID
app.get('/api/cars/:id', async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query('SELECT * FROM cars WHERE id = $1', [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Car not found' });
        }
        
        res.json(result.rows[0]);
    } catch (error) {
        console.error('Get car error:', error);
        res.status(500).json({ error: 'Failed to fetch car' });
    }
});

// ==================== BOOKING ROUTES ====================

// Create booking
app.post('/api/bookings', authenticateToken, async (req, res) => {
    try {
        const { car_id, start_date, end_date } = req.body;
        const user_id = req.user.id;
        
        // Check user's age and license
        const userCheck = await db.query(
            'SELECT age, license_number FROM users WHERE id = $1',
            [user_id]
        );
        
        if (userCheck.rows.length === 0) {
            return res.status(404).json({ error: 'User not found' });
        }
        
        const user = userCheck.rows[0];
        if (!user.age || user.age < 21) {
            return res.status(400).json({ error: 'Must be at least 21 years old to rent' });
        }
        
        if (!user.license_number) {
            return res.status(400).json({ error: 'Valid driver license required' });
        }
        
        // Check car availability
        const carCheck = await db.query(
            'SELECT * FROM cars WHERE id = $1 AND status = $2',
            [car_id, 'Available']
        );
        
        if (carCheck.rows.length === 0) {
            return res.status(400).json({ error: 'Car not available' });
        }
        
        const car = carCheck.rows[0];
        
        // Calculate total days and price
        const start = new Date(start_date);
        const end = new Date(end_date);
        const total_days = Math.ceil((end - start) / (1000 * 60 * 60 * 24)) + 1;
        const total_price = total_days * car.daily_price;
        
        // Create booking
        const result = await db.query(
            `INSERT INTO bookings (user_id, car_id, start_date, end_date, total_days, total_price)
             VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
            [user_id, car_id, start_date, end_date, total_days, total_price]
        );
        
        res.status(201).json({
            message: 'Booking created successfully',
            booking: result.rows[0]
        });
    } catch (error) {
        console.error('Create booking error:', error);
        res.status(500).json({ error: 'Failed to create booking' });
    }
});

// Extend booking
app.put('/api/bookings/:id/extend', authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { new_end_date } = req.body;
        const user_id = req.user.id;
        
        // Get booking
        const bookingCheck = await db.query(
            'SELECT * FROM bookings WHERE id = $1 AND user_id = $2',
            [id, user_id]
        );
        
        if (bookingCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found' });
        }
        
        const booking = bookingCheck.rows[0];
        
        // Get car price
        const carResult = await db.query('SELECT daily_price FROM cars WHERE id = $1', [booking.car_id]);
        const car = carResult.rows[0];
        
        // Calculate new total
        const start = new Date(booking.start_date);
        const newEnd = new Date(new_end_date);
        const new_total_days = Math.ceil((newEnd - start) / (1000 * 60 * 60 * 24)) + 1;
        const additional_days = new_total_days - booking.total_days;
        const additional_price = additional_days * car.daily_price;
        const new_total_price = booking.total_price + additional_price;
        
        // Update booking
        const result = await db.query(
            `UPDATE bookings SET end_date = $1, total_days = $2, total_price = $3
             WHERE id = $4 RETURNING *`,
            [new_end_date, new_total_days, new_total_price, id]
        );
        
        res.json({
            message: 'Booking extended successfully',
            booking: result.rows[0],
            additional_price
        });
    } catch (error) {
        console.error('Extend booking error:', error);
        res.status(500).json({ error: 'Failed to extend booking' });
    }
});

// Get user's bookings
app.get('/api/bookings/my', authenticateToken, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT b.*, c.brand, c.model, c.image_url, c.daily_price
             FROM bookings b
             JOIN cars c ON b.car_id = c.id
             WHERE b.user_id = $1
             ORDER BY b.created_at DESC`,
            [req.user.id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Get bookings error:', error);
        res.status(500).json({ error: 'Failed to fetch bookings' });
    }
});

// ==================== PAYMENT ROUTES ====================

// Create payment
app.post('/api/payments', authenticateToken, upload.single('receipt'), async (req, res) => {
    try {
        const { booking_id, bank_account_number, amount_paid } = req.body;
        
        // Verify booking belongs to user
        const bookingCheck = await db.query(
            'SELECT * FROM bookings WHERE id = $1 AND user_id = $2',
            [booking_id, req.user.id]
        );
        
        if (bookingCheck.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found' });
        }
        
        const transaction_receipt_url = req.file ? `/uploads/${req.file.filename}` : null;
        
        const result = await db.query(
            `INSERT INTO payments (booking_id, bank_account_number, amount_paid, transaction_receipt_url)
             VALUES ($1, $2, $3, $4) RETURNING *`,
            [booking_id, bank_account_number, amount_paid, transaction_receipt_url]
        );
        
        res.status(201).json({
            message: 'Payment submitted successfully',
            payment: result.rows[0]
        });
    } catch (error) {
        console.error('Create payment error:', error);
        res.status(500).json({ error: 'Failed to submit payment' });
    }
});

// Get user's payments
app.get('/api/payments/my', authenticateToken, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT p.*, b.car_id, c.brand, c.model
             FROM payments p
             JOIN bookings b ON p.booking_id = b.id
             JOIN cars c ON b.car_id = c.id
             WHERE b.user_id = $1
             ORDER BY p.payment_date DESC`,
            [req.user.id]
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Get payments error:', error);
        res.status(500).json({ error: 'Failed to fetch payments' });
    }
});

// ==================== ADMIN ROUTES ====================

// Get dashboard stats
app.get('/api/admin/dashboard-stats', authenticateToken, requireAdmin, async (req, res) => {
    try {
        // Total revenue
        const revenueResult = await db.query(
            `SELECT COALESCE(SUM(amount_paid), 0) as total_revenue
             FROM payments WHERE status = 'Verified'`
        );
        
        // Active rentals
        const activeRentalsResult = await db.query(
            `SELECT COUNT(*) as active_rentals
             FROM bookings WHERE status = 'Confirmed' AND end_date >= CURRENT_DATE`
        );
        
        // Total bookings
        const totalBookingsResult = await db.query(
            `SELECT COUNT(*) as total_bookings FROM bookings`
        );
        
        // Pending bookings
        const pendingBookingsResult = await db.query(
            `SELECT COUNT(*) as pending_bookings
             FROM bookings WHERE status = 'Pending'`
        );
        
        // Most requested cars
        const popularCarsResult = await db.query(
            `SELECT c.brand, c.model, COUNT(b.id) as rental_count
             FROM cars c
             LEFT JOIN bookings b ON c.id = b.car_id
             GROUP BY c.id, c.brand, c.model
             ORDER BY rental_count DESC
             LIMIT 5`
        );
        
        // Monthly revenue
        const monthlyRevenueResult = await db.query(
            `SELECT DATE_TRUNC('month', payment_date) as month,
                    SUM(amount_paid) as revenue
             FROM payments
             WHERE status = 'Verified'
             GROUP BY DATE_TRUNC('month', payment_date)
             ORDER BY month DESC
             LIMIT 6`
        );
        
        // Occupancy rate
        const totalCarsResult = await db.query('SELECT COUNT(*) as total FROM cars');
        const reservedCarsResult = await db.query(
            `SELECT COUNT(DISTINCT car_id) as reserved
             FROM bookings WHERE status = 'Confirmed' AND end_date >= CURRENT_DATE`
        );
        
        const totalCars = parseInt(totalCarsResult.rows[0].total);
        const reservedCars = parseInt(reservedCarsResult.rows[0].reserved);
        const occupancyRate = totalCars > 0 ? (reservedCars / totalCars) * 100 : 0;
        
        res.json({
            totalRevenue: parseFloat(revenueResult.rows[0].total_revenue),
            activeRentals: parseInt(activeRentalsResult.rows[0].active_rentals),
            totalBookings: parseInt(totalBookingsResult.rows[0].total_bookings),
            pendingBookings: parseInt(pendingBookingsResult.rows[0].pending_bookings),
            occupancyRate: Math.round(occupancyRate * 100) / 100,
            popularCars: popularCarsResult.rows,
            monthlyRevenue: monthlyRevenueResult.rows
        });
    } catch (error) {
        console.error('Dashboard stats error:', error);
        res.status(500).json({ error: 'Failed to fetch dashboard stats' });
    }
});

// Add new car
app.post('/api/admin/cars', authenticateToken, requireAdmin, upload.single('image'), async (req, res) => {
    try {
        const { brand, model, size, seats, engine_power, color, manufacturing_year, daily_price } = req.body;
        const image_url = req.file ? `/uploads/${req.file.filename}` : null;
        
        const result = await db.query(
            `INSERT INTO cars (brand, model, size, seats, engine_power, color, manufacturing_year, daily_price, image_url)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
            [brand, model, size, seats, engine_power, color, manufacturing_year, daily_price, image_url]
        );
        
        res.status(201).json({
            message: 'Car added successfully',
            car: result.rows[0]
        });
    } catch (error) {
        console.error('Add car error:', error);
        res.status(500).json({ error: 'Failed to add car' });
    }
});

// Update car
app.put('/api/admin/cars/:id', authenticateToken, requireAdmin, upload.single('image'), async (req, res) => {
    try {
        const { id } = req.params;
        const { brand, model, size, seats, engine_power, color, manufacturing_year, daily_price, status } = req.body;
        
        let query = `UPDATE cars SET brand = $1, model = $2, size = $3, seats = $4, 
                     engine_power = $5, color = $6, manufacturing_year = $7, daily_price = $8, status = $9`;
        let params = [brand, model, size, seats, engine_power, color, manufacturing_year, daily_price, status];
        
        if (req.file) {
            query += `, image_url = $10`;
            params.push(`/uploads/${req.file.filename}`);
        }
        
        query += ` WHERE id = $${params.length + 1} RETURNING *`;
        params.push(id);
        
        const result = await db.query(query, params);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Car not found' });
        }
        
        res.json({
            message: 'Car updated successfully',
            car: result.rows[0]
        });
    } catch (error) {
        console.error('Update car error:', error);
        res.status(500).json({ error: 'Failed to update car' });
    }
});

// Delete car
app.delete('/api/admin/cars/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const result = await db.query('DELETE FROM cars WHERE id = $1 RETURNING *', [id]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Car not found' });
        }
        
        res.json({ message: 'Car deleted successfully' });
    } catch (error) {
        console.error('Delete car error:', error);
        res.status(500).json({ error: 'Failed to delete car' });
    }
});

// Get all bookings (admin)
app.get('/api/admin/bookings', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT b.*, c.brand, c.model, c.image_url, u.full_name, u.email
             FROM bookings b
             JOIN cars c ON b.car_id = c.id
             JOIN users u ON b.user_id = u.id
             ORDER BY b.created_at DESC`
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Get all bookings error:', error);
        res.status(500).json({ error: 'Failed to fetch bookings' });
    }
});

// Update booking status (admin)
app.put('/api/admin/bookings/:id', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        
        const result = await db.query(
            'UPDATE bookings SET status = $1 WHERE id = $2 RETURNING *',
            [status, id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Booking not found' });
        }
        
        res.json({
            message: 'Booking status updated',
            booking: result.rows[0]
        });
    } catch (error) {
        console.error('Update booking error:', error);
        res.status(500).json({ error: 'Failed to update booking' });
    }
});

// Get all payments (admin)
app.get('/api/admin/payments', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT p.*, b.car_id, c.brand, c.model, u.full_name, u.email
             FROM payments p
             JOIN bookings b ON p.booking_id = b.id
             JOIN cars c ON b.car_id = c.id
             JOIN users u ON b.user_id = u.id
             ORDER BY p.payment_date DESC`
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Get all payments error:', error);
        res.status(500).json({ error: 'Failed to fetch payments' });
    }
});

// Verify payment (admin)
app.put('/api/admin/payments/:id/verify', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        
        const result = await db.query(
            `UPDATE payments SET status = 'Verified' WHERE id = $1 RETURNING *`,
            [id]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ error: 'Payment not found' });
        }
        
        // Update booking status to Confirmed
        await db.query(
            `UPDATE bookings SET status = 'Confirmed' WHERE id = $1`,
            [result.rows[0].booking_id]
        );
        
        res.json({
            message: 'Payment verified successfully',
            payment: result.rows[0]
        });
    } catch (error) {
        console.error('Verify payment error:', error);
        res.status(500).json({ error: 'Failed to verify payment' });
    }
});

// Get all users (admin)
app.get('/api/admin/users', authenticateToken, requireAdmin, async (req, res) => {
    try {
        const result = await db.query(
            `SELECT id, email, role, full_name, age, national_id_number, license_number, created_at
             FROM users ORDER BY created_at DESC`
        );
        res.json(result.rows);
    } catch (error) {
        console.error('Get users error:', error);
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err, req, res, next) => {
    console.error(err.stack);
    res.status(500).json({ error: err.message || 'Something went wrong!' });
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

module.exports = app;
