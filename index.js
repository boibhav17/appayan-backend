require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { createClient } = require('@supabase/supabase-js');
const { sendBookingEnquiryNotification } = require('./services/emailService');

const app = express();
const PORT = process.env.PORT || 5000;

// Enable CORS for frontend requests (supports comma-separated ALLOWED_ORIGIN or '*')
const allowedOrigins = process.env.ALLOWED_ORIGIN
  ? process.env.ALLOWED_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
  : null;

app.use(cors({
  origin: allowedOrigins && allowedOrigins.length > 0 ? allowedOrigins : '*',
}));

app.use(express.json());

// Initialize Supabase Client
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('CRITICAL ERROR: SUPABASE_URL or SUPABASE_ANON_KEY is not defined in environment variables.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

/**
 * Root / Health Check Endpoints
 */
app.get('/', (req, res) => {
  res.json({ service: 'appayan-backend', status: 'ok' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date() });
});

/**
 * GET /api/rooms
 * Fetch all available rooms ordered by display_order.
 */
app.get('/api/rooms', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('rooms')
      .select('id, title, type, price, image_url, features')
      .eq('is_available', true)
      .order('display_order', { ascending: true });

    if (error) {
      console.error('[getRooms] Supabase error:', error.message);
      return res.status(500).json({ error: error.message });
    }

    res.json(data ?? []);
  } catch (err) {
    console.error('[getRooms] Catch error:', err.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

/**
 * GET /api/reviews
 * Fetch all approved guest reviews.
 */
app.get('/api/reviews', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('id, name, role, text, rating')
      .eq('is_visible', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('[getReviews] Supabase error:', error.message);
      return res.status(500).json({ error: error.message });
    }

    res.json(data ?? []);
  } catch (err) {
    console.error('[getReviews] Catch error:', err.message);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

/**
 * POST /api/enquiries
 * Submit a booking enquiry.
 */
app.post('/api/enquiries', async (req, res) => {
  try {
    const { name, phone, email, check_in, check_out, room_type, message } = req.body;

    const trimmedName = name?.toString().trim();
    const trimmedPhone = phone?.toString().trim();
    const trimmedEmail = email?.toString().trim() || null;
    const checkIn = check_in?.toString() || null;
    const checkOut = check_out?.toString() || null;
    const roomType = room_type?.toString() || null;
    const trimmedMessage = message?.toString().trim() || null;

    // Server-side validation
    if (!trimmedName || trimmedName.length < 2) {
      return res.status(400).json({ success: false, message: 'Please enter your full name.' });
    }
    if (!trimmedPhone || !/^[6-9]\d{9}$/.test(trimmedPhone)) {
      return res.status(400).json({ success: false, message: 'Please enter a valid 10-digit Indian mobile number.' });
    }

    const { error } = await supabase.from('enquiries').insert([
      {
        name: trimmedName,
        phone: trimmedPhone,
        email: trimmedEmail,
        check_in: checkIn,
        check_out: checkOut,
        room_type: roomType,
        message: trimmedMessage,
      },
    ]);

    if (error) {
      console.error('[submitEnquiry] Supabase error:', error.message);
      return res.status(500).json({
        success: false,
        message: 'Something went wrong. Please call us directly at +91 82502 11126.',
      });
    }

    // Trigger email notification (non-blocking so API response returns fast)
    sendBookingEnquiryNotification({
      name: trimmedName,
      phone: trimmedPhone,
      email: trimmedEmail,
      check_in: checkIn,
      check_out: checkOut,
      room_type: roomType,
      message: trimmedMessage,
    }).catch((emailErr) => {
      console.error('[submitEnquiry] Async email error:', emailErr);
    });

    res.json({
      success: true,
      message: "Thank you! We've received your enquiry and will contact you shortly.",
    });
  } catch (err) {
    console.error('[submitEnquiry] Catch error:', err.message);
    res.status(500).json({
      success: false,
      message: 'Something went wrong. Please call us directly at +91 82502 11126.',
    });
  }
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
