require('dotenv').config();
const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const session = require('express-session');
const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

const app = express();
const port = process.env.PORT || 3000;

// Connexion à la base de données SQLite
const db = new sqlite3.Database('database.db');

// Middleware
app.use(express.static('public'));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
    secret: process.env.SESSION_SECRET || 'mon_secret_session',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false }
}));

// Middleware d'authentification
const requireAuth = (req, res, next) => {
    if (req.session.userId) {
        next();
    } else {
        res.redirect('/admin.html');
    }
};

// Routes API

// Connexion admin
app.post('/api/login', (req, res) => {
    const { username, password } = req.body;
    
    db.get('SELECT * FROM users WHERE username = ? AND password = ?', 
        [username, password], (err, user) => {
            if (err) {
                return res.status(500).json({ error: 'Erreur serveur' });
            }
            
            if (!user) {
                return res.status(401).json({ error: 'Utilisateur ou mot de passe incorrect' });
            }
            
            req.session.userId = user.id;
            req.session.username = user.username;
            res.json({ success: true, user: { username: user.username, email: user.email } });
        }
    );
});

// Déconnexion
app.post('/api/logout', (req, res) => {
    req.session.destroy();
    res.json({ success: true });
});

// Vérifier l'authentification
app.get('/api/check-auth', (req, res) => {
    if (req.session.userId) {
        res.json({ authenticated: true, username: req.session.username });
    } else {
        res.json({ authenticated: false });
    }
});

// Ajouter un certificat
app.post('/api/certificats', requireAuth, (req, res) => {
    const { nom_complet, email, date_obtention } = req.body;
    const numero_certificat = 'CERT-' + Date.now() + '-' + Math.random().toString(36).substr(2, 6);
    
    db.run(
        `INSERT INTO certificates 
         (nom_complet, email, numero_certificat, date_obtention)
         VALUES (?, ?, ?, ?)`,
        [nom_complet, email, numero_certificat, date_obtention],
        function(err) {
            if (err) {
                console.error('Erreur:', err);
                return res.status(500).json({ error: 'Erreur lors de la création' });
            }
            
            const certificatId = this.lastID;
            
            // Récupérer le certificat créé
            db.get('SELECT * FROM certificates WHERE id = ?', [certificatId], async (err, certificat) => {
                if (err) {
                    return res.status(500).json({ error: 'Erreur serveur' });
                }
                
                try {
                    // Générer le PDF
                    await genererPDF(certificat);
                    
                    res.json({ 
                        success: true, 
                        certificat: certificat,
                        message: 'Certificat créé avec succès' 
                    });
                } catch (pdfError) {
                    console.error('Erreur PDF:', pdfError);
                    res.status(500).json({ error: 'Erreur lors de la génération du PDF' });
                }
            });
        }
    );
});

// Récupérer tous les certificats
// CORRECT - Retourne du JSON
app.get('/api/certificats', (req, res) => {
    console.log('📋 Route /api/certificats appelée');
    
    db.all(
        `SELECT * FROM certificates ORDER BY date_creation DESC`,
        (err, rows) => {
            if (err) {
                console.error('Erreur SQL:', err);
                return res.status(500).json({ error: 'Erreur serveur' });
            }
            
            console.log(`✅ Retourne ${rows.length} certificats en JSON`);
            // IMPORTANT: Utilisez res.json(), pas res.redirect() !
            res.json(rows);
        }
    );
});

// Rechercher un certificat (pour le public)
app.get('/api/rechercher/:nom', (req, res) => {
    const nom = req.params.nom.toLowerCase();
    
    db.all(
        `SELECT * FROM certificates 
         WHERE LOWER(nom_complet) LIKE ? 
         ORDER BY nom_complet`,
        [`%${nom}%`],
        (err, rows) => {
            if (err) {
                console.error('Erreur:', err);
                return res.status(500).json({ error: 'Erreur serveur' });
            }
            res.json(rows);
        }
    );
});

// Télécharger un certificat
app.get('/api/download/:id', (req, res) => {
    const id = req.params.id;
    
    db.get('SELECT * FROM certificates WHERE id = ?', [id], (err, certificat) => {
        if (err) {
            return res.status(500).json({ error: 'Erreur serveur' });
        }
        
        if (!certificat) {
            return res.status(404).json({ error: 'Certificat non trouvé' });
        }
        
        const filePath = path.join(__dirname, 'public', 'certificats', `${certificat.numero_certificat}.pdf`);
        
        if (fs.existsSync(filePath)) {
            const fileName = `certificat-${certificat.nom_complet.replace(/\s+/g, '_')}.pdf`;
            res.download(filePath, fileName);
        } else {
            res.status(404).json({ error: 'Fichier PDF non trouvé' });
        }
    });
});

// Supprimer un certificat
app.delete('/api/certificats/:id', requireAuth, (req, res) => {
    const id = req.params.id;
    
    db.get('SELECT * FROM certificates WHERE id = ?', [id], (err, certificat) => {
        if (err || !certificat) {
            return res.status(404).json({ error: 'Certificat non trouvé' });
        }
        
        // Supprimer le fichier PDF
        const filePath = path.join(__dirname, 'public', 'certificats', `${certificat.numero_certificat}.pdf`);
        if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
        }
        
        db.run('DELETE FROM certificates WHERE id = ?', [id], function(err) {
            if (err) {
                return res.status(500).json({ error: 'Erreur serveur' });
            }
            res.json({ success: true, message: 'Certificat supprimé' });
        });
    });
});

// Route de test
app.get('/api/test', (req, res) => {
    db.get('SELECT COUNT(*) as count FROM certificates', (err, row) => {
        if (err) {
            res.json({ error: err.message });
        } else {
            res.json({ 
                message: 'API fonctionnelle', 
                certificats_count: row.count,
                database: 'SQLite'
            });
        }
    });
});

// Fonction pour générer le PDF
function genererPDF(certificat) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ 
            size: 'A4', 
            margin: 50
        });
        
        const fileName = `${certificat.numero_certificat}.pdf`;
        const certDir = path.join(__dirname, 'public', 'certificats');
        const filePath = path.join(certDir, fileName);
        
        // Créer le dossier s'il n'existe pas
        if (!fs.existsSync(certDir)) {
            fs.mkdirSync(certDir, { recursive: true });
        }
        
        const stream = fs.createWriteStream(filePath);
        doc.pipe(stream);
        
        // Contenu du certificat
        doc.fontSize(25)
           .text('CERTIFICAT DE RÉUSSITE', { align: 'center' });
        
        doc.moveDown(2);
        
        doc.fontSize(16)
           .text('Ce certificat est décerné à :', { align: 'center' });
        
        doc.moveDown();
        doc.fontSize(24)
           .text(certificat.nom_complet, { align: 'center' });
        
        doc.moveDown(2);
        
        doc.fontSize(14)
           .text('Pour avoir complété avec succès le programme de formation.', { align: 'center' });
        
        doc.moveDown(3);
        
        doc.fontSize(12)
           .text(`Numéro du certificat : ${certificat.numero_certificat}`, { align: 'center' });
        
        const dateFormatee = new Date(certificat.date_obtention).toLocaleDateString('fr-FR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric'
        });
        doc.text(`Date d'obtention : ${dateFormatee}`, { align: 'center' });
        
        doc.moveDown(4);
        
        // Signature
        doc.text('Signature', 100, doc.y, { width: 150, align: 'center' });
        doc.text('_________________________', 100, doc.y + 20, { width: 150, align: 'center' });
        
        doc.end();
        
        stream.on('finish', () => {
            // Mettre à jour le chemin du fichier dans la base de données
            db.run('UPDATE certificates SET fichier_pdf = ? WHERE id = ?', 
                   [fileName, certificat.id], 
                   (err) => {
                       if (err) console.error('Erreur mise à jour BD:', err);
                       resolve();
                   });
        });
        
        stream.on('error', reject);
    });
}

// Page d'accueil
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Démarrer le serveur
app.listen(port, () => {
    console.log(`✅ Serveur démarré sur http://localhost:${port}`);
    console.log(`📁 Base de données: database.db`);
    console.log(`🔑 Admin: admin / admin123`);
    console.log(`📄 Téléchargement: http://localhost:${port}/download.html`);
    console.log(`👨‍💼 Admin: http://localhost:${port}/admin.html`);
});