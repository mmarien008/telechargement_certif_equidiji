const sqlite3 = require('sqlite3').verbose();
const path = require('path');

console.log('🔧 Initialisation de la base de données...');

// Chemin de la base de données
const dbPath = path.join(__dirname, 'database.db');
console.log(`📁 Base de données: ${dbPath}`);

// Créer la connexion
const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('❌ Erreur connexion:', err.message);
        return;
    }
    console.log('✅ Connecté à SQLite');
});

// Fonction principale
function initialiserBaseDeDonnees() {
    // 1. Créer la table users (simplifiée)
    db.run(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            email TEXT,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('❌ Table users:', err.message);
        } else {
            console.log('✅ Table "users" créée');
            
            // Ajouter l'admin
            db.run(`
                INSERT OR IGNORE INTO users (username, password, email)
                VALUES ('admin', 'admin123', 'admin@example.com')
            `, function(err) {
                if (err) {
                    console.error('❌ Admin:', err.message);
                } else if (this.changes > 0) {
                    console.log('👑 Admin créé!');
                    console.log('   👤 Utilisateur: admin');
                    console.log('   🔐 Mot de passe: admin123');
                } else {
                    console.log('✅ Admin existe déjà');
                }
            });
        }
    });

    // 2. Créer la table certificates (simplifiée)
    db.run(`
        CREATE TABLE IF NOT EXISTS certificates (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nom_complet TEXT NOT NULL,
            email TEXT,
            numero_certificat TEXT UNIQUE NOT NULL,
            date_obtention DATE NOT NULL,
            fichier_pdf TEXT,
            date_creation DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    `, (err) => {
        if (err) {
            console.error('❌ Table certificates:', err.message);
        } else {
            console.log('✅ Table "certificates" créée');
            
            // Ajouter des certificats de test
            setTimeout(() => {
                ajouterCertificatsTest();
            }, 500);
        }
    });
}

// Fonction pour ajouter des certificats de test
function ajouterCertificatsTest() {
    db.get("SELECT COUNT(*) as count FROM certificates", (err, row) => {
        if (err) return;
        
        if (row.count === 0) {
            console.log('📝 Ajout de certificats de test...');
            
            const certificatsTest = [
                ['Jean Dupont', 'jean.dupont@email.com', 'CERT-001', '2024-01-15'],
                ['Marie Martin', 'marie.martin@email.com', 'CERT-002', '2024-01-20'],
                ['Pierre Durand', 'pierre.durand@email.com', 'CERT-003', '2024-02-01'],
                ['Sophie Bernard', 'sophie.bernard@email.com', 'CERT-004', '2024-02-10'],
                ['Thomas Leroy', 'thomas.leroy@email.com', 'CERT-005', '2024-02-15']
            ];
            
            let added = 0;
            certificatsTest.forEach((cert, index) => {
                db.run(
                    `INSERT INTO certificates 
                     (nom_complet, email, numero_certificat, date_obtention)
                     VALUES (?, ?, ?, ?)`,
                    cert,
                    (err) => {
                        if (!err) {
                            added++;
                            console.log(`   ✅ ${cert[0]} ajouté`);
                        }
                        
                        if (added === certificatsTest.length) {
                            afficherStatistiques();
                        }
                    }
                );
            });
        } else {
            afficherStatistiques();
        }
    });
}

// Fonction pour afficher les statistiques
function afficherStatistiques() {
    setTimeout(() => {
        db.get("SELECT COUNT(*) as count FROM users", (err, usersRow) => {
            db.get("SELECT COUNT(*) as count FROM certificates", (err, certsRow) => {
                console.log('\n📊 Statistiques:');
                console.log(`   👥 Utilisateurs: ${usersRow.count}`);
                console.log(`   📄 Certificats: ${certsRow.count}`);
                
                // Afficher quelques exemples
                db.all("SELECT nom_complet, numero_certificat FROM certificates LIMIT 3", (err, rows) => {
                    if (!err && rows.length > 0) {
                        console.log('\n📋 Exemples de certificats:');
                        rows.forEach(cert => {
                            console.log(`   • ${cert.nom_complet} (${cert.numero_certificat})`);
                        });
                    }
                    
                    console.log('\n✨ Initialisation terminée!');
                    console.log('\n🚀 Pour démarrer:');
                    console.log('   npm start');
                    console.log('\n🔗 URLs:');
                    console.log('   http://localhost:3000');
                    console.log('   http://localhost:3000/admin.html');
                    console.log('   http://localhost:3000/download.html');
                    
                    // Fermer la connexion
                    db.close((err) => {
                        if (err) console.error('❌ Fermeture:', err.message);
                    });
                });
            });
        });
    }, 1000);
}

// Exécuter l'initialisation
initialiserBaseDeDonnees();