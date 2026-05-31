# SmartMart AI Analytics Platform - System Architecture & Database Schema

## Architecture Overview
- **Backend:** Node.js, Express.js
- **Database:** MongoDB (Mongoose)
- **Auth:** JWT, bcrypt
- **Frontend:** Vanilla HTML/CSS/JS (GSAP, Chart.js, Lottie)

## Database Schemas (Mongoose)

### 1. User Schema
```javascript
const userSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  password: { type: String, required: true },
  role: { type: String, enum: ['admin', 'manager', 'viewer'], default: 'admin' },
  avatar: String,
  settings: {
    theme: { type: String, default: 'dark' },
    notifications: { type: Boolean, default: true }
  }
}, { timestamps: true });
```

### 2. Product Schema
```javascript
const productSchema = new mongoose.Schema({
  name: { type: String, required: true },
  sku: { type: String, unique: true },
  category: { type: String, required: true },
  costPrice: { type: Number, required: true },
  sellingPrice: { type: Number, required: true },
  currentStock: { type: Number, default: 0 },
  lowStockThreshold: { type: Number, default: 10 },
  image: String,
  supplier: String
}, { timestamps: true });
```

### 3. Sale Schema
```javascript
const saleSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  quantitySold: { type: Number, required: true },
  totalRevenue: { type: Number, required: true },
  totalProfit: { type: Number, required: true },
  saleDate: { type: Date, default: Date.now },
  category: String
}, { timestamps: true });
```

### 4. Expense Schema
```javascript
const expenseSchema = new mongoose.Schema({
  title: { type: String, required: true },
  amount: { type: Number, required: true },
  category: { type: String, required: true }, // Operational, Marketing, etc.
  date: { type: Date, default: Date.now }
}, { timestamps: true });
```

### 5. Forecast Schema (AI Generated)
```javascript
const forecastSchema = new mongoose.Schema({
  product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
  predictionType: { type: String, enum: ['sales', 'demand', 'revenue'] },
  predictedValue: Number,
  confidenceScore: Number,
  forecastDate: Date,
  insights: [String]
}, { timestamps: true });
```
