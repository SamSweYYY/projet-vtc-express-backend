const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcrypt');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const mongoURI = process.env.MONGO_URI || 'mongodb://localhost:27017/vtc_db';

mongoose.connect(mongoURI)
.then(() => {
    console.log("Connecté à MongoDB");
})
.catch(err => {
    console.error("Erreur de connexion à MongoDB:", err);
});

// ============ SCHEMAS ============

const ChauffeurSchema = new mongoose.Schema({
    nom: { type: String, required: true },
    prenom: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String },
    telephone: { type: String, required: true },
    vehicule: { type: String },
    categorie: { type: String, enum: ['eco', 'confort', 'van'] },
    disponible: { type: Boolean, default: false },
    statut: { type: String, enum: ['disponible', 'en_course', 'en_pause', 'hors_service'], default: 'hors_service' },
    latitude: { type: Number },
    longitude: { type: Number },
    role: { type: String, enum: ['admin', 'user', 'client'], default: 'user' },
});

const Chauffeur = mongoose.model('chauffeurs', ChauffeurSchema);

// --- Reservation schema (client bookings) ---
const ReservationSchema = new mongoose.Schema({
    clientId: { type: mongoose.Schema.Types.ObjectId, ref: 'chauffeurs', required: true },
    chauffeurId: { type: mongoose.Schema.Types.ObjectId, ref: 'chauffeurs' },
    categorie: { type: String, enum: ['eco', 'confort', 'van'], required: true },
    depart: { type: String, required: true },
    arrivee: { type: String, required: true },
    dateReservation: { type: Date, default: Date.now },
    dateCourse: { type: Date, required: true },
    passagers: { type: Number, default: 1 },
    prix: { type: Number },
    statut: { type: String, enum: ['en_attente', 'confirmee', 'en_cours', 'terminee', 'annulee'], default: 'en_attente' },
    note: { type: String },
});

const Reservation = mongoose.model('reservations', ReservationSchema);

// --- Course (Trip) schema ---
const CourseSchema = new mongoose.Schema({
    chauffeurId: { type: mongoose.Schema.Types.ObjectId, ref: 'chauffeurs', required: true },
    date: { type: Date, default: Date.now },
    depart: { type: String, required: true },
    arrivee: { type: String, required: true },
    distance: { type: Number }, // km
    prix: { type: Number },     // euros
    duree: { type: Number },    // minutes
    statut: { type: String, enum: ['terminee', 'annulee', 'en_cours'], default: 'terminee' },
});

const Course = mongoose.model('courses', CourseSchema);

// --- Revenu (daily revenue) schema ---
const RevenuSchema = new mongoose.Schema({
    chauffeurId: { type: mongoose.Schema.Types.ObjectId, ref: 'chauffeurs', required: true },
    date: { type: Date, default: Date.now },
    montant: { type: Number, required: true },
    courses: { type: Number, default: 1 },
    note: { type: String },
});

const Revenu = mongoose.model('revenus', RevenuSchema);

// ============ ROUTE DE TEST ============

// GET health check
app.get("/", async (req, res) => {
    res.json({ 
        message: "API VTC Manager is running",
        timestamp: new Date(),
        mongoConnected: mongoose.connection.readyState === 1
    });
});

// GET tous les chauffeurs
app.get("/chauffeurs", async (req, res) => {
    try {
        const chauffeurs = await Chauffeur.find().select('-password');
        res.json(chauffeurs);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET un chauffeur/utilisateur par ID
app.get("/chauffeurs/:id", async (req, res) => {
    try {
        const chauffeur = await Chauffeur.findById(req.params.id).select('-password');
        if (!chauffeur) {
            return res.status(404).json({ message: "Utilisateur non trouvé" });
        }
        res.json(chauffeur);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST créer un chauffeur (inscription)
app.post("/chauffeurs", async (req, res) => {
    try {
        const { password, ...rest } = req.body;
        const data = { ...rest };
        if (password) {
            data.password = await bcrypt.hash(password, 10);
        }
        const chauffeur = new Chauffeur(data);
        await chauffeur.save();
        const result = chauffeur.toObject();
        delete result.password;
        res.status(201).json(result);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// ============ UTILISATEURS (Alternative pour les clients) ============

// GET tous les utilisateurs
app.get("/users", async (req, res) => {
    try {
        const users = await Chauffeur.find().select('-password');
        res.json(users);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET un utilisateur par ID
app.get("/users/:id", async (req, res) => {
    try {
        const user = await Chauffeur.findById(req.params.id).select('-password');
        if (!user) {
            return res.status(404).json({ message: "Utilisateur non trouvé" });
        }
        res.json(user);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// PUT mettre à jour un utilisateur
app.put("/users/:id", async (req, res) => {
    try {
        const { password, ...updateData } = req.body;
        
        // Si le mot de passe est fourni et non vide, le hasher
        if (password && password.trim()) {
            updateData.password = await bcrypt.hash(password, 10);
        }
        
        const user = await Chauffeur.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true }
        ).select('-password');
        
        if (!user) {
            return res.status(404).json({ message: "Utilisateur non trouvé" });
        }
        res.json(user);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE supprimer un utilisateur
app.delete("/users/:id", async (req, res) => {
    try {
        await Chauffeur.findByIdAndDelete(req.params.id);
        res.json({ message: "Utilisateur supprimé" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST login (endpoint original avec majuscule - garder pour rétrocompatibilité)
app.post("/Login", async (req, res) => {
    try {
        const { email, password } = req.body;
        const chauffeur = await Chauffeur.findOne({ email });
        if (!chauffeur) {
            return res.status(401).json({ error: "Email inconnu" });
        }
        if (chauffeur.password) {
            const valid = await bcrypt.compare(password, chauffeur.password);
            if (!valid) {
                return res.status(401).json({ error: "Mot de passe incorrect" });
            }
        }
        const data = chauffeur.toObject();
        delete data.password;
        res.json({ token: "session-active", chauffeur: data });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// PUT mettre à jour un chauffeur
app.put("/chauffeurs/:id", async (req, res) => {
    try {
        const { password, ...updateData } = req.body;
        
        // Si le mot de passe est fourni et non vide, le hasher
        if (password && password.trim()) {
            updateData.password = await bcrypt.hash(password, 10);
        }
        
        const chauffeur = await Chauffeur.findByIdAndUpdate(
            req.params.id,
            updateData,
            { new: true }
        ).select('-password');
        
        if (!chauffeur) {
            return res.status(404).json({ message: "Chauffeur non trouvé" });
        }
        res.json(chauffeur);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE supprimer un chauffeur
app.delete("/chauffeurs/:id", async (req, res) => {
    try {
        await Chauffeur.findByIdAndDelete(req.params.id);
        res.json({ message: "Chauffeur supprimé" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET toutes les courses (avec populate chauffeur)
app.get("/courses", async (req, res) => {
    try {
        const courses = await Course.find()
            .populate('chauffeurId', 'nom prenom vehicule')
            .sort({ date: -1 });
        res.json(courses);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET une course par ID
app.get("/courses/:id", async (req, res) => {
    try {
        const course = await Course.findById(req.params.id)
            .populate('chauffeurId', 'nom prenom vehicule');
        if (!course) {
            return res.status(404).json({ message: "Course non trouvée" });
        }
        res.json(course);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET courses d'un chauffeur
app.get("/courses/chauffeur/:id", async (req, res) => {
    try {
        const courses = await Course.find({ chauffeurId: req.params.id }).sort({ date: -1 });
        res.json(courses);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET stats des 7 derniers jours (courses par jour)
app.get("/courses/stats/weekly", async (req, res) => {
    try {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        sevenDaysAgo.setHours(0, 0, 0, 0);

        const stats = await Course.aggregate([
            { $match: { date: { $gte: sevenDaysAgo } } },
            { $group: {
                _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
                courses: { $sum: 1 },
                revenus: { $sum: "$prix" },
                distance: { $sum: "$distance" },
            }},
            { $sort: { _id: 1 } }
        ]);

        // Fill missing days
        const result = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const key = d.toISOString().slice(0, 10);
            const found = stats.find(s => s._id === key);
            const dayNames = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];
            result.push({
                jour: dayNames[d.getDay()],
                date: key,
                courses: found ? found.courses : 0,
                revenus: found ? found.revenus : 0,
                distance: found ? Math.round(found.distance) : 0,
            });
        }
        res.json(result);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST créer une course
app.post("/courses", async (req, res) => {
    try {
        const course = new Course(req.body);
        await course.save();
        res.status(201).json(course);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT mettre à jour une course
app.put("/courses/:id", async (req, res) => {
    try {
        const course = await Course.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true }
        ).populate('chauffeurId', 'nom prenom vehicule');
        if (!course) {
            return res.status(404).json({ message: "Course non trouvée" });
        }
        res.json(course);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE supprimer une course
app.delete("/courses/:id", async (req, res) => {
    try {
        await Course.findByIdAndDelete(req.params.id);
        res.json({ message: "Course supprimée" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============ REVENUS ============

// GET tous les revenus
app.get("/revenus", async (req, res) => {
    try {
        const revenus = await Revenu.find()
            .populate('chauffeurId', 'nom prenom')
            .sort({ date: -1 });
        res.json(revenus);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST déclarer un revenu
app.post("/revenus", async (req, res) => {
    try {
        const revenu = new Revenu(req.body);
        await revenu.save();
        res.status(201).json(revenu);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// GET total revenus des 7 derniers jours
app.get("/revenus/stats/weekly", async (req, res) => {
    try {
        const sevenDaysAgo = new Date();
        sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
        const result = await Revenu.aggregate([
            { $match: { date: { $gte: sevenDaysAgo } } },
            { $group: { _id: null, total: { $sum: "$montant" }, count: { $sum: "$courses" } } }
        ]);
        res.json(result[0] || { total: 0, count: 0 });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============ RESERVATIONS (Client bookings) ============

// Prix de base par catégorie
const PRIX_BASE = { eco: 15, confort: 25, van: 40 };
const PRIX_KM = { eco: 1.2, confort: 1.8, van: 2.5 };

// GET toutes les réservations (admin)
app.get("/reservations", async (req, res) => {
    try {
        const reservations = await Reservation.find()
            .populate('clientId', 'nom prenom email telephone')
            .populate('chauffeurId', 'nom prenom vehicule categorie')
            .sort({ dateReservation: -1 });
        res.json(reservations);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET réservations d'un client
app.get("/reservations/client/:id", async (req, res) => {
    try {
        const reservations = await Reservation.find({ clientId: req.params.id })
            .populate('chauffeurId', 'nom prenom vehicule categorie')
            .sort({ dateReservation: -1 });
        res.json(reservations);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET une réservation par ID (doit être après les routes spécifiques)
app.get("/reservations/:id", async (req, res) => {
    try {
        const reservation = await Reservation.findById(req.params.id)
            .populate('clientId', 'nom prenom email telephone')
            .populate('chauffeurId', 'nom prenom vehicule categorie');
        if (!reservation) {
            return res.status(404).json({ message: "Réservation non trouvée" });
        }
        res.json(reservation);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST créer une réservation
app.post("/reservations", async (req, res) => {
    try {
        const { categorie, distance } = req.body;
        // Auto-calculate price if distance provided
        if (distance && categorie && !req.body.prix) {
            req.body.prix = Math.round(PRIX_BASE[categorie] + (distance * PRIX_KM[categorie]));
        }
        const reservation = new Reservation(req.body);
        await reservation.save();
        const populated = await Reservation.findById(reservation._id)
            .populate('clientId', 'nom prenom email telephone')
            .populate('chauffeurId', 'nom prenom vehicule categorie');
        res.status(201).json(populated);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// PUT mettre à jour une réservation (statut, assign chauffeur, etc.)
app.put("/reservations/:id", async (req, res) => {
    try {
        const reservation = await Reservation.findByIdAndUpdate(
            req.params.id,
            req.body,
            { new: true }
        )
            .populate('clientId', 'nom prenom email telephone')
            .populate('chauffeurId', 'nom prenom vehicule categorie');
        if (!reservation) {
            return res.status(404).json({ message: "Réservation non trouvée" });
        }
        res.json(reservation);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

// DELETE annuler/supprimer une réservation
app.delete("/reservations/:id", async (req, res) => {
    try {
        await Reservation.findByIdAndDelete(req.params.id);
        res.json({ message: "Réservation supprimée" });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET chauffeurs disponibles par catégorie
app.get("/chauffeurs/disponibles/:categorie", async (req, res) => {
    try {
        const chauffeurs = await Chauffeur.find({
            role: 'user',
            categorie: req.params.categorie,
            $or: [{ statut: 'disponible' }, { disponible: true }]
        }).select('-password');
        res.json(chauffeurs);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============ CATEGORIE SERVICES ============

// Catégories disponibles
const categories = [
    { _id: '1', code: 'eco', libelle: 'Eco', description: 'Véhicule économique - 3 passagers', passagers: 3, prixBase: 15, prixKm: 1.2 },
    { _id: '2', code: 'confort', libelle: 'Confort', description: 'Véhicule confortable - 4 passagers', passagers: 4, prixBase: 25, prixKm: 1.8 },
    { _id: '3', code: 'van', libelle: 'Van', description: 'Van spacieux - 6-7 passagers', passagers: 7, prixBase: 40, prixKm: 2.5 }
];

// GET toutes les catégories
app.get("/categories", async (req, res) => {
    try {
        res.json(categories);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// GET une catégorie par code
app.get("/categories/:code", async (req, res) => {
    try {
        const categorie = categories.find(c => c.code === req.params.code);
        if (!categorie) {
            return res.status(404).json({ message: "Catégorie non trouvée" });
        }
        res.json(categorie);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// ============ AUTHENTIFICATION ============

// POST login (endpoint standard)
app.post("/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        const chauffeur = await Chauffeur.findOne({ email });
        if (!chauffeur) {
            return res.status(401).json({ error: "Email inconnu" });
        }
        if (chauffeur.password) {
            const valid = await bcrypt.compare(password, chauffeur.password);
            if (!valid) {
                return res.status(401).json({ error: "Mot de passe incorrect" });
            }
        }
        const data = chauffeur.toObject();
        delete data.password;
        res.json({ token: "session-active", chauffeur: data, user: data });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
});

// POST signup (endpoint standard)
app.post("/auth/signup", async (req, res) => {
    try {
        const { password, ...rest } = req.body;
        const data = { ...rest };
        if (password) {
            data.password = await bcrypt.hash(password, 10);
        }
        const chauffeur = new Chauffeur(data);
        await chauffeur.save();
        const result = chauffeur.toObject();
        delete result.password;
        res.status(201).json({ token: "session-active", chauffeur: result, user: result });
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
