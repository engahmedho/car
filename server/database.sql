-- Car Rental Management System Database Schema - Saudi Market Edition
-- PostgreSQL

-- Drop tables if they exist (for clean setup)
DROP TABLE IF EXISTS incidents CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS bookings CASCADE;
DROP TABLE IF EXISTS cars CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- Users Table
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) DEFAULT 'Customer' CHECK (role IN ('Admin', 'Customer')),
    full_name VARCHAR(255) NOT NULL,
    age INTEGER CHECK (age >= 21),
    national_id_number VARCHAR(10),
    license_number VARCHAR(20),
    phone_number VARCHAR(15),
    city VARCHAR(50) DEFAULT 'Riyadh',
    id_image_url TEXT,
    license_image_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Cars Table - Saudi Market Favorites
CREATE TABLE cars (
    id SERIAL PRIMARY KEY,
    brand VARCHAR(100) NOT NULL,
    model VARCHAR(100) NOT NULL,
    size VARCHAR(20) CHECK (size IN ('Small', 'Medium', 'Large', 'SUV', 'Luxury')),
    seats INTEGER CHECK (seats IN (4, 5, 6, 7, 8)),
    engine_power VARCHAR(50),
    color VARCHAR(50),
    manufacturing_year INTEGER,
    daily_price DECIMAL(10, 2) NOT NULL,
    image_url TEXT,
    status VARCHAR(20) DEFAULT 'Available' CHECK (status IN ('Available', 'Reserved', 'Maintenance')),
    rental_status INTEGER DEFAULT 0,
    branch VARCHAR(50) DEFAULT 'Riyadh',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Bookings Table
CREATE TABLE bookings (
    id SERIAL PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
    car_id INTEGER REFERENCES cars(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    total_days INTEGER NOT NULL,
    total_price DECIMAL(10, 2) NOT NULL,
    status VARCHAR(20) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Confirmed', 'Completed', 'Cancelled')),
    pickup_branch VARCHAR(50) DEFAULT 'Riyadh',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT valid_dates CHECK (end_date >= start_date)
);

-- Payments Table - SAR Currency
CREATE TABLE payments (
    id SERIAL PRIMARY KEY,
    booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
    bank_account_number VARCHAR(50),
    amount_paid DECIMAL(10, 2) NOT NULL,
    transaction_receipt_url TEXT,
    status VARCHAR(20) DEFAULT 'Pending' CHECK (status IN ('Pending', 'Verified')),
    payment_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    currency VARCHAR(3) DEFAULT 'SAR'
);

-- Incidents Table
CREATE TABLE incidents (
    id SERIAL PRIMARY KEY,
    booking_id INTEGER REFERENCES bookings(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    incident_image_url TEXT,
    reported_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX idx_bookings_user_id ON bookings(user_id);
CREATE INDEX idx_bookings_car_id ON bookings(car_id);
CREATE INDEX idx_bookings_status ON bookings(status);
CREATE INDEX idx_payments_booking_id ON payments(booking_id);
CREATE INDEX idx_cars_status ON cars(status);
CREATE INDEX idx_cars_size ON cars(size);
CREATE INDEX idx_cars_branch ON cars(branch);

-- Function to update car rental status based on bookings
CREATE OR REPLACE FUNCTION update_car_rental_status()
RETURNS TRIGGER AS $$
BEGIN
    -- If booking is confirmed and active, update car rental_status
    IF NEW.status = 'Confirmed' AND NEW.end_date >= CURRENT_DATE THEN
        UPDATE cars 
        SET rental_status = NEW.total_days,
            status = 'Reserved'
        WHERE id = NEW.car_id;
    -- If booking is completed or cancelled, reset car status
    ELSIF NEW.status IN ('Completed', 'Cancelled') OR NEW.end_date < CURRENT_DATE THEN
        UPDATE cars 
        SET rental_status = 0,
            status = 'Available'
        WHERE id = NEW.car_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to automatically update car status
CREATE TRIGGER trigger_update_car_status
AFTER INSERT OR UPDATE ON bookings
FOR EACH ROW
EXECUTE FUNCTION update_car_rental_status();

-- Insert sample admin user (password: admin123)
INSERT INTO users (email, password_hash, role, full_name, age, phone_number, city, national_id_number)
VALUES ('admin@carrental.sa', '$2b$10$YourHashedPasswordHere', 'Admin', 'أحمد الغامدي', 35, '+966501234567', 'Riyadh', '1023456789');

-- Insert Saudi Market Cars - Premium Fleet
INSERT INTO cars (brand, model, size, seats, engine_power, color, manufacturing_year, daily_price, image_url, status, branch) VALUES
-- Toyota Camry - The Saudi Favorite
('Toyota', 'Camry', 'Medium', 5, '2.5L 203HP', 'White', 2024, 250.00, '/car-toyota-camry.jpg', 'Available', 'Riyadh'),

-- Nissan Patrol - The Desert King
('Nissan', 'Patrol', 'SUV', 7, '5.6L V8 400HP', 'Black', 2023, 850.00, '/car-nissan-patrol.jpg', 'Available', 'Riyadh'),

-- Lexus ES 350 - Executive Luxury
('Lexus', 'ES 350', 'Luxury', 5, '3.5L V6 302HP', 'Titanium', 2024, 550.00, '/car-lexus-es350.jpg', 'Available', 'Jeddah'),

-- Hyundai Elantra - Economy Choice
('Hyundai', 'Elantra', 'Small', 5, '2.0L 147HP', 'Silver', 2024, 180.00, '/car-hyundai-elantra.jpg', 'Available', 'Bisha'),

-- Land Cruiser VXR - Ultimate Luxury SUV
('Toyota', 'Land Cruiser VXR', 'SUV', 7, '5.7L V8 381HP', 'White', 2023, 1200.00, '/car-land-cruiser.jpg', 'Available', 'Riyadh'),

-- BMW X5 - German Engineering
('BMW', 'X5', 'SUV', 5, '3.0L 335HP', 'Black', 2024, 750.00, '/car-bmw-x5.jpg', 'Available', 'Jeddah'),

-- Mercedes S-Class - Flagship Luxury
('Mercedes', 'S-Class', 'Luxury', 5, '4.0L V8 496HP', 'Silver', 2024, 1500.00, '/car-mercedes-sclass.jpg', 'Available', 'Riyadh'),

-- GMC Yukon - American Muscle
('GMC', 'Yukon', 'SUV', 8, '6.2L V8 420HP', 'White', 2023, 650.00, '/car-gmc-yukon.jpg', 'Available', 'Jeddah'),

-- Lexus LX 600 - Premium SUV
('Lexus', 'LX 600', 'SUV', 7, '3.5L Twin-Turbo 409HP', 'Black', 2024, 1100.00, '/car-lexus-lx600.jpg', 'Available', 'Riyadh'),

-- Hyundai Tucson - Compact SUV
('Hyundai', 'Tucson', 'Medium', 5, '2.5L 187HP', 'Gray', 2024, 220.00, '/car-hyundai-tucson.jpg', 'Available', 'Bisha');

-- Insert sample customer users with Saudi names
INSERT INTO users (email, password_hash, role, full_name, age, national_id_number, license_number, phone_number, city) VALUES
('ahmed.alghamdi@email.sa', '$2b$10$hash', 'Customer', 'أحمد الغامدي', 28, '1098765432', '123456789', '+966501112222', 'Riyadh'),
('sarah.aldossari@email.sa', '$2b$10$hash', 'Customer', 'سارة الدوسري', 32, '1087654321', '987654321', '+966502223333', 'Jeddah'),
('mohammed.alshehri@email.sa', '$2b$10$hash', 'Customer', 'محمد الشهري', 25, '1076543210', '456789123', '+966503334444', 'Bisha'),
('fatima.alotaibi@email.sa', '$2b$10$hash', 'Customer', 'فاطمة العتيبي', 29, '1065432109', '789123456', '+966504445555', 'Riyadh'),
('khalid.alqahtani@email.sa', '$2b$10$hash', 'Customer', 'خالد القحطاني', 35, '1054321098', '321654987', '+966505556666', 'Jeddah');
