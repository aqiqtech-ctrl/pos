// Aqiq POS: i18n.js, the languages of the cashier and management screens.
// The screens are written in English. In French or Spanish this file replaces each text as it appears;
// in English it does nothing. To correct a translation, change it in the lists below.
// Product, staff and shop names are never translated. Load it in <head>, before ui.js.

// ---------- whole texts: English | French | Spanish ----------
const WORDS = `
Sign in | Se connecter | Iniciar sesión
Sign in as | Se connecter en tant que | Entrar como
Cashier | Caissier | Cajero
Management | Gestion | Gestión
Accountant | Comptable | Contable
Owner | Propriétaire | Propietario
Manager | Gérant | Gerente
Supervisor | Superviseur | Supervisor
Store ID | N° du magasin | N.º de tienda
6 digits | 6 chiffres | 6 dígitos
Email | E-mail | Correo electrónico
Password | Mot de passe | Contraseña
Create account | Créer un compte | Crear cuenta
First time here? Create an account | Première visite ? Créez un compte | ¿Primera vez aquí? Cree una cuenta
Already have an account? Sign in | Vous avez déjà un compte ? Connectez-vous | ¿Ya tiene una cuenta? Inicie sesión
I don't know my Store ID | Je ne connais pas mon n° de magasin | No sé mi n.º de tienda
Sign in with a Store ID | Se connecter avec un n° de magasin | Entrar con un n.º de tienda
🌙 Dark | 🌙 Sombre | 🌙 Oscuro
☀️ Light | ☀️ Clair | ☀️ Claro
Switch to light mode | Passer en mode clair | Cambiar a modo claro
Switch to dark mode | Passer en mode sombre | Cambiar a modo oscuro
⬇ Install app | ⬇ Installer l'appli | ⬇ Instalar la app
Soon | Bientôt | Pronto
No shop is linked to this account | Aucun magasin n'est lié à ce compte | Ninguna tienda está vinculada a esta cuenta
You are signed in as | Vous êtes connecté en tant que | Ha iniciado sesión como
I work in a shop | Je travaille dans un magasin | Trabajo en una tienda
Ask your manager to add exactly this email in Management → Staff, then press Check again. | Demandez à votre gérant d'ajouter exactement cet e-mail dans Gestion → Personnel, puis appuyez sur Vérifier à nouveau. | Pida a su gerente que añada exactamente este correo en Gestión → Personal y pulse Comprobar de nuevo.
Check again | Vérifier à nouveau | Comprobar de nuevo
I own a business and want to set it up | J'ai un commerce et je veux le configurer | Tengo un negocio y quiero configurarlo
Sign out and use another email | Se déconnecter et utiliser un autre e-mail | Cerrar sesión y usar otro correo
Set up your business | Configurez votre commerce | Configure su negocio
For business owners only. Signed in as | Réservé aux propriétaires. Connecté en tant que | Solo para propietarios. Sesión iniciada como
I'm staff, go back | Je suis employé, retour | Soy empleado, volver
Business name | Nom du commerce | Nombre del negocio
Name in Arabic | Nom en arabe | Nombre en árabe
Delamo Fast Food | Café Central | Café Central
Business type | Type de commerce | Tipo de negocio
Restaurant | Restaurant | Restaurante
Coffee shop | Café | Cafetería
Drive-through window | Service au volant | Autoservicio
Dine-in | Sur place | Para comer aquí
Convenience store | Épicerie | Tienda de conveniencia
Other | Autre | Otro
Main branch name | Nom du magasin principal | Nombre de la sucursal principal
Main branch | Magasin principal | Sucursal principal
Language | Langue | Idioma
Currency | Devise | Moneda
Time zone | Fuseau horaire | Zona horaria
Choose… | Choisir… | Elegir…
Do you charge VAT or tax? | Facturez-vous la TVA ou une taxe ? | ¿Cobra IVA o algún impuesto?
VAT rate % | Taux de TVA % | Tipo de IVA %
Menu prices are | Les prix du menu sont | Los precios del menú son
VAT included | TVA comprise | IVA incluido
VAT added on top | TVA ajoutée en plus | IVA añadido aparte
Your name | Votre nom | Su nombre
Load a sample menu to try the cashier (you can delete it later) | Charger un menu d'exemple pour essayer la caisse (vous pourrez le supprimer) | Cargar un menú de ejemplo para probar la caja (podrá borrarlo después)
Create business | Créer le commerce | Crear negocio
The business was created, but its language, currency and time zone were not saved. Set them in Management → Business settings before you sell. | Le commerce a été créé, mais sa langue, sa devise et son fuseau horaire n'ont pas été enregistrés. Réglez-les dans Gestion → Paramètres avant de vendre. | El negocio se creó, pero no se guardaron su idioma, moneda y zona horaria. Configúrelos en Gestión → Ajustes antes de vender.
Account deactivated | Compte désactivé | Cuenta desactivada
Your account has been deactivated. Ask the owner or manager to reactivate it. | Votre compte a été désactivé. Demandez au propriétaire ou au gérant de le réactiver. | Su cuenta ha sido desactivada. Pida al propietario o al gerente que la reactive.
Sign out | Se déconnecter | Cerrar sesión
Start session | Ouvrir la session | Abrir sesión de caja
Shop | Magasin | Tienda
Branch | Magasin | Sucursal
Count the cash in the drawer now ( | Comptez les espèces dans le tiroir maintenant ( | Cuente ahora el efectivo del cajón (
Count all the cash in the drawer now ( | Comptez toutes les espèces dans le tiroir maintenant ( | Cuente ahora todo el efectivo del cajón (
Start selling | Commencer à vendre | Empezar a vender
Management portal | Portail de gestion | Portal de gestión
Low stock | Stock bas | Existencias bajas
Stock | Stock | Existencias
Admin | Gestion | Gestión
End session | Fermer la session | Cerrar caja
Search menu… | Chercher dans le menu… | Buscar en el menú…
Tap an item to start an order | Touchez un article pour commencer une commande | Toque un producto para empezar un pedido
Customer phone (optional) | Téléphone du client (facultatif) | Teléfono del cliente (opcional)
Name | Nom | Nombre
Subtotal | Sous-total | Subtotal
VAT | TVA | IVA
Total | Total | Total
Clear | Effacer | Vaciar
Pay | Payer | Cobrar
Note | Note | Nota
e.g. no salt | ex. sans sel | p. ej. sin sal
One less | Un de moins | Uno menos
One more | Un de plus | Uno más
Quantity | Quantité | Cantidad
Choose quantity 1 to 9 | Choisir une quantité de 1 à 9 | Elegir cantidad de 1 a 9
Cancel | Annuler | Cancelar
Add | Ajouter | Añadir
Choose the size | Choisissez la taille | Elija el tamaño
Payment | Paiement | Pago
Cash | Espèces | Efectivo
Card | Carte | Tarjeta
Cash + card | Espèces + carte | Efectivo + tarjeta
Cash received | Espèces reçues | Efectivo recibido
Change: | Monnaie à rendre : | Cambio:
Card amount | Montant par carte | Importe con tarjeta
Cash part: | Part en espèces : | Parte en efectivo:
Print receipt for this customer | Imprimer le ticket pour ce client | Imprimir recibo para este cliente
Back | Retour | Volver
Confirm payment | Confirmer le paiement | Confirmar pago
Order | Commande | Pedido
paid | payée | pagado
Print receipt | Imprimer le ticket | Imprimir recibo
New order | Nouvelle commande | Nuevo pedido
OK | OK | OK
Notes | Notes | Notas
Takeaway | À emporter | Para llevar
Drive-thru | Au volant | Autoservicio
Pick-up | Retrait | Recogida
Delivery | Livraison | Entrega
All | Tout | Todo
List | Liste | Lista
Grid | Grille | Cuadrícula
Large | Grand | Grande
By category | Par catégorie | Por categoría
Groups | Groupes | Grupos
Combo | Formule | Combo
No items. | Aucun article. | Sin productos.
Free | Gratuit | Gratis
free | gratuit | gratis
Remove | Retirer | Quitar
Clear the current order and sign out? | Effacer la commande en cours et se déconnecter ? | ¿Vaciar el pedido actual y cerrar sesión?
Clear this order? | Effacer cette commande ? | ¿Vaciar este pedido?
End your session before signing out. | Fermez votre session de caisse avant de vous déconnecter. | Cierre la caja antes de cerrar sesión.
Check your email to confirm the account, then sign in. | Consultez vos e-mails pour confirmer le compte, puis connectez-vous. | Revise su correo para confirmar la cuenta y luego inicie sesión.
Not added yet. Check that the email in Staff is spelled exactly like the one above. | Pas encore ajouté. Vérifiez que l'e-mail dans Personnel est écrit exactement comme ci-dessus. | Aún no está añadido. Compruebe que el correo en Personal esté escrito exactamente como arriba.
Cash received is less than the total. | Les espèces reçues sont inférieures au total. | El efectivo recibido es menor que el total.
Finish or clear the current order first. | Terminez ou effacez d'abord la commande en cours. | Primero termine o vacíe el pedido actual.
Everything is above its alert level. | Tout est au-dessus du seuil d'alerte. | Todo está por encima del nivel de alerta.
Cash you counted | Espèces comptées | Efectivo contado
Done | Terminé | Listo
Orders | Commandes | Pedidos
Cash sales | Ventes en espèces | Ventas en efectivo
Card sales | Ventes par carte | Ventas con tarjeta
Opening cash | Espèces au départ | Efectivo inicial
Expected in drawer | Attendu dans le tiroir | Esperado en el cajón
Counted | Compté | Contado
Difference | Écart | Diferencia
Invalid login credentials | E-mail ou mot de passe incorrect | Correo o contraseña incorrectos
User already registered | Ce compte existe déjà | Esta cuenta ya existe
Email not confirmed | E-mail pas encore confirmé | Correo aún no confirmado
Password should be at least 6 characters. | Le mot de passe doit avoir au moins 6 caractères. | La contraseña debe tener al menos 6 caracteres.
Failed to fetch | Connexion impossible. Vérifiez votre internet. | Sin conexión. Compruebe su internet.
0 items | 0 article | 0 productos
1 item | 1 article | 1 producto
Next | Suivant | Siguiente
‹ Add more | ‹ Ajouter | ‹ Añadir más
Review | Vérification | Revisión
Changing a paid order | Modification d'une commande payée | Cambiando un pedido pagado
Sold out | Épuisé | Agotado
Tap an item to mark it sold out. | Touchez un article pour le marquer épuisé. | Toque un producto para marcarlo agotado.
Tap again when it's back | Touchez-le encore quand il est de retour | Tóquelo otra vez cuando vuelva a haber
This item is sold out. To sell it again, press Sold out and tap it. | Cet article est épuisé. Pour le revendre, appuyez sur Épuisé et touchez-le. | Este producto está agotado. Para venderlo de nuevo, pulse Agotado y tóquelo.
Online | En ligne | En línea
Online orders | Commandes en ligne | Pedidos en línea
Close | Fermer | Cerrar
Accept | Accepter | Aceptar
Ready | Prête | Listo
Picked up | Retirée | Recogido
Print | Imprimer | Imprimir
No online orders waiting. | Aucune commande en ligne en attente. | No hay pedidos en línea pendientes.
No internet: orders can't be saved until it's back | Pas d'internet : les commandes ne peuvent pas être enregistrées avant son retour | Sin internet: los pedidos no se pueden guardar hasta que vuelva
To leave, press End session or Sign out. | Pour quitter, appuyez sur Fermer la session ou Se déconnecter. | Para salir, pulse Cerrar caja o Cerrar sesión.
Wrong item | Mauvais article | Producto equivocado
Customer changed their mind | Le client a changé d'avis | El cliente cambió de opinión
Quality problem | Problème de qualité | Problema de calidad
Took too long | Trop d'attente | Tardó demasiado
Item not available | Article non disponible | Producto no disponible
Orders in this session | Commandes de cette session | Pedidos de esta sesión
Tap an order to print it, or to add and remove items. | Touchez une commande pour l'imprimer ou modifier ses articles. | Toque un pedido para imprimirlo o para añadir y quitar productos.
Order number | N° de commande | N.º de pedido
Save or cancel the change you started first. | Enregistrez ou annulez d'abord la modification en cours. | Primero guarde o cancele el cambio que empezó.
Cancelled | Annulée | Cancelado
Changed | Modifiée | Modificado
Completed | Terminée | Completado
All items removed | Tous les articles retirés | Todos los productos quitados
No order with that number. | Aucune commande avec ce numéro. | No hay pedido con ese número.
No orders in this session yet. | Aucune commande dans cette session. | Aún no hay pedidos en esta sesión.
What changed | Ce qui a changé | Qué cambió
Add or remove items | Ajouter ou retirer des articles | Añadir o quitar productos
Cancel change | Annuler la modification | Cancelar cambio
Tap an item in the menu to add it | Touchez un article du menu pour l'ajouter | Toque un producto del menú para añadirlo
Remove one less | En retirer un de moins | Quitar uno menos
Remove one more | En retirer un de plus | Quitar uno más
Already paid | Déjà payé | Ya pagado
Save change | Enregistrer la modification | Guardar cambio
No money to collect or give back | Rien à encaisser ni à rendre | Nada que cobrar ni devolver
Why is it removed? | Pourquoi est-ce retiré ? | ¿Por qué se quita?
Write the reason | Écrivez la raison | Escriba el motivo
Was it already made? | Était-ce déjà préparé ? | ¿Ya estaba preparado?
No, back to stock | Non, retour au stock | No, vuelve a existencias
Yes, count as waste | Oui, compter en perte | Sí, contar como merma
How does the customer pay the difference? | Comment le client paie-t-il la différence ? | ¿Cómo paga el cliente la diferencia?
Give back as | Rembourser en | Devolver en
Print the new receipt | Imprimer le nouveau ticket | Imprimir el recibo nuevo
Write the reason. | Écrivez la raison. | Escriba el motivo.
Choose why it is removed. | Choisissez la raison du retrait. | Elija por qué se quita.
Say whether it was already made. | Indiquez si c'était déjà préparé. | Indique si ya estaba preparado.
All items were removed. | Tous les articles ont été retirés. | Se quitaron todos los productos.
Loading… | Chargement… | Cargando…
Back to sign in | Retour à la connexion | Volver al inicio de sesión
Dashboard | Tableau de bord | Panel
Alerts | Alertes | Alertas
Cashier sessions | Sessions de caisse | Sesiones de caja
Menu | Menu | Menú
Inventory | Inventaire | Inventario
Suppliers & purchases | Fournisseurs et achats | Proveedores y compras
Branches | Magasins | Sucursales
Staff | Personnel | Personal
Receipt design | Modèle du ticket | Diseño del recibo
Business settings | Paramètres | Ajustes
Open cashier | Ouvrir la caisse | Abrir caja
Save | Enregistrer | Guardar
Something went wrong | Un problème est survenu | Algo salió mal
No access | Accès refusé | Sin acceso
Your account has been deactivated. Ask the owner to reactivate it. | Votre compte a été désactivé. Demandez au propriétaire de le réactiver. | Su cuenta ha sido desactivada. Pida al propietario que la reactive.
This portal is for owners, managers and accountants. Cashiers use the cashier screen. | Ce portail est réservé aux propriétaires, gérants et comptables. Les caissiers utilisent l'écran de caisse. | Este portal es para propietarios, gerentes y contables. Los cajeros usan la pantalla de caja.
All branches | Tous les magasins | Todas las sucursales
Today | Aujourd'hui | Hoy
Yesterday | Hier | Ayer
Last 7 days | 7 derniers jours | Últimos 7 días
Last 30 days | 30 derniers jours | Últimos 30 días
This month | Ce mois-ci | Este mes
Custom… | Personnalisé… | Personalizado…
Nothing here yet. | Rien ici pour l'instant. | Aún no hay nada aquí.
Allow pop-ups to print | Autorisez les pop-ups pour imprimer | Permita las ventanas emergentes para imprimir
📷 Upload photo | 📷 Envoyer une photo | 📷 Subir foto
Automatic icon | Icône automatique | Icono automático
Search icons: burger, coffee, بطاطس… | Chercher une icône (en anglais) : burger, coffee… | Buscar icono (en inglés): burger, coffee…
Or paste a photo link | Ou collez le lien d'une photo | O pegue el enlace de una foto
Photo storage isn't set up yet. Run 06_images.sql in Supabase first. | Le stockage des photos n'est pas encore configuré. | El almacenamiento de fotos aún no está configurado.
New photo, uploaded when you save | Nouvelle photo, envoyée à l'enregistrement | Foto nueva, se sube al guardar
Automatic icon, chosen from the product name | Icône automatique, choisie d'après le nom du produit | Icono automático, elegido según el nombre del producto
Chosen icon | Icône choisie | Icono elegido
Photo | Photo | Foto
No icon found | Aucune icône trouvée | Ningún icono encontrado
This photo can't be read here. Use a JPG, PNG or WebP picture. | Cette photo ne peut pas être lue. Utilisez une image JPG, PNG ou WebP. | Esta foto no se puede leer. Use una imagen JPG, PNG o WebP.
Sales | Ventes | Ventas
incl. VAT | TVA comprise | IVA incluido
none cancelled | aucune annulée | ninguno cancelado
Average order | Commande moyenne | Pedido medio
per order | par commande | por pedido
VAT collected | TVA collectée | IVA cobrado
Purchases | Achats | Compras
Sales by day | Ventes par jour | Ventas por día
Orders by type | Commandes par type | Pedidos por tipo
Best sellers | Meilleures ventes | Más vendidos
Least ordered | Les moins commandés | Menos pedidos
Sales by branch | Ventes par magasin | Ventas por sucursal
No sales in this period. | Aucune vente sur cette période. | Sin ventas en este periodo.
Export Excel (CSV) | Exporter Excel (CSV) | Exportar Excel (CSV)
All statuses | Tous les statuts | Todos los estados
All types | Tous les types | Todos los tipos
Not paid yet | Pas encore payée | Aún sin pagar
Time | Heure | Hora
Type | Type | Tipo
Customer | Client | Cliente
Status | Statut | Estado
No orders in this period. | Aucune commande sur cette période. | Sin pedidos en este periodo.
Order no | N° commande | N.º pedido
Date | Date | Fecha
Phone | Téléphone | Teléfono
Bank transfer | Virement bancaire | Transferencia bancaria
On credit | À crédit | A crédito
Reason: | Raison : | Motivo:
Changes to this order | Modifications de cette commande | Cambios en este pedido
Cancel order | Annuler la commande | Cancelar pedido
Nothing was changed | Rien n'a été modifié | No se cambió nada
Order cancelled | Commande annulée | Pedido cancelado
Exact | Exact | Exacto
Started | Début | Inicio
Ended | Fin | Fin
Open now | Ouverte | Abierta ahora
Open | Ouverte | Abierta
Start cash | Fond de caisse | Efectivo inicial
Expected | Attendu | Esperado
Expected cash | Espèces attendues | Efectivo esperado
Counted cash | Espèces comptées | Efectivo contado
No sessions in this period. | Aucune session sur cette période. | Sin sesiones en este periodo.
Expected = start cash + cash sales. Cashiers see none of these figures. | Attendu = fond de caisse + ventes en espèces. Les caissiers ne voient aucun de ces chiffres. | Esperado = efectivo inicial + ventas en efectivo. Los cajeros no ven estas cifras.
Print a test | Imprimer un essai | Imprimir una prueba
Top of the receipt | Haut du ticket | Parte superior del recibo
Show | Afficher | Mostrar
Logo | Logo | Logotipo
Logo and name | Logo et nom | Logotipo y nombre
Logo size | Taille du logo | Tamaño del logotipo
Small | Petit | Pequeño
Medium | Moyen | Mediano
Upload logo | Envoyer un logo | Subir logotipo
Remove logo | Retirer le logo | Quitar logotipo
Receipt printers print black only, so a dark logo on white looks best. | Les imprimantes de tickets n'impriment qu'en noir : un logo foncé sur fond blanc rend mieux. | Las impresoras de recibos solo imprimen en negro: un logotipo oscuro sobre blanco se ve mejor.
Registered business name, if different (used in the ZATCA QR) | Raison sociale, si différente | Razón social, si es distinta
Branch name | Nom du magasin | Nombre de la sucursal
Address | Adresse | Dirección
Phone number | Téléphone | Teléfono
Item prices | Prix des articles | Precios de los productos
Including VAT | TVA comprise | Con IVA
Before VAT | Hors TVA | Sin IVA
Cashier name | Nom du caissier | Nombre del cajero
Order type | Type de commande | Tipo de pedido
Customer name or phone | Nom ou téléphone du client | Nombre o teléfono del cliente
Date, time, VAT amount and total are always printed. The ZATCA QR code prints when VAT is on and your VAT number is saved. | La date, l'heure, la TVA (si activée) et le total sont toujours imprimés. | La fecha, la hora, el IVA (si está activado) y el total siempre se imprimen.
Bottom and paper | Bas du ticket et papier | Parte inferior y papel
Message at the bottom | Message en bas | Mensaje al final
Text size | Taille du texte | Tamaño del texto
Normal | Normal | Normal
Paper width | Largeur du papier | Ancho del papel
Print automatically after payment (the cashier can untick it for each customer) | Imprimer automatiquement après le paiement (le caissier peut le décocher pour chaque client) | Imprimir automáticamente tras el pago (el cajero puede desmarcarlo para cada cliente)
Save receipt | Enregistrer le ticket | Guardar recibo
Sample order. | Commande d'exemple. | Pedido de ejemplo.
Upload a logo first, or choose “Name”. | Envoyez d'abord un logo, ou choisissez « Nom ». | Primero suba un logotipo o elija «Nombre».
Receipt saved. Cashiers get it when they refresh the page. | Ticket enregistré. Les caissiers l'auront en actualisant la page. | Recibo guardado. Los cajeros lo verán al actualizar la página.
Reorder suggestions | Suggestions de réapprovisionnement | Sugerencias de reposición
Export | Exporter | Exportar
+ Inventory item | + Article d'inventaire | + Artículo de inventario
All items | Tous les articles | Todos los artículos
Low stock only | Stock bas uniquement | Solo existencias bajas
Search… | Chercher… | Buscar…
Item | Article | Artículo
Brand | Marque | Marca
In stock | En stock | En existencias
Alert at | Alerte à | Alerta en
Inactive | Inactif | Inactivo
Low | Bas | Bajo
Adjust | Ajuster | Ajustar
History | Historique | Historial
No inventory items yet. Add things like burger buns, fries or cheese. | Aucun article d'inventaire. Ajoutez par exemple des pains, des frites ou du fromage. | Aún no hay artículos. Añada por ejemplo panes, patatas o queso.
Arabic | Arabe | Árabe
Unit | Unité | Unidad
New inventory item | Nouvel article d'inventaire | Nuevo artículo de inventario
Arabic name | Nom en arabe | Nombre en árabe
French fries | Frites | Patatas fritas
Americana, Sunbulah… | Marque… | Marca…
pcs, kg, box, slice | pcs, kg, boîte, tranche | uds, kg, caja, loncha
Alert the cashier at or below | Alerter le caissier à partir de | Avisar al cajero a partir de
Active | Actif | Activo
Item saved | Article enregistré | Artículo guardado
What happened | Que s'est-il passé | Qué pasó
Stock count — set the exact amount | Comptage : indiquer la quantité exacte | Recuento: fijar la cantidad exacta
Add stock | Ajouter du stock | Añadir existencias
Waste / spoiled | Perte / abîmé | Merma / estropeado
Remove (other) | Retirer (autre) | Quitar (otro)
Apply | Appliquer | Aplicar
Enter a quantity | Indiquez une quantité | Indique una cantidad
Stock updated | Stock mis à jour | Existencias actualizadas
Purchase | Achat | Compra
Sale | Vente | Venta
Adjustment | Ajustement | Ajuste
Waste | Perte | Merma
Void (returned) | Annulation (retour) | Anulación (devuelto)
When | Quand | Cuándo
Reason | Raison | Motivo
Change | Changement | Cambio
No movements yet. | Aucun mouvement. | Aún no hay movimientos.
Print purchase order | Imprimer le bon de commande | Imprimir orden de compra
Supplier | Fournisseur | Proveedor
— choose — | — choisir — | — elegir —
On hand | Disponible | Disponible
Uses / day | Utilisé / jour | Uso / día
No inventory items yet. | Aucun article d'inventaire. | Aún no hay artículos de inventario.
All quantities are 0 | Toutes les quantités sont à 0 | Todas las cantidades son 0
Purchase order | Bon de commande | Orden de compra
Suppliers | Fournisseurs | Proveedores
+ Supplier | + Fournisseur | + Proveedor
VAT no | N° de TVA | N.º de IVA
We owe | Nous devons | Debemos
No suppliers yet. | Aucun fournisseur. | Aún no hay proveedores.
+ Record purchase | + Enregistrer un achat | + Registrar compra
All suppliers | Tous les fournisseurs | Todos los proveedores
Any payment | Tous les paiements | Cualquier pago
Paid | Payé | Pagado
Partly paid | Partiellement payé | Pagado en parte
Unpaid | Non payé | Sin pagar
Invoice | Facture | Factura
Paid by | Payé par | Pagado con
Payment method | Mode de paiement | Forma de pago
Remaining | Reste | Pendiente
No purchases in this period. | Aucun achat sur cette période. | Sin compras en este periodo.
New supplier | Nouveau fournisseur | Nuevo proveedor
VAT number | Numéro de TVA | Número de IVA
Supplier saved | Fournisseur enregistré | Proveedor guardado
Add inventory items first (Inventory page) | Ajoutez d'abord des articles (page Inventaire) | Primero añada artículos (página Inventario)
On credit (pay later) | À crédit (payer plus tard) | A crédito (pagar después)
Mixed | Mixte | Mixto
Record purchase | Enregistrer un achat | Registrar compra
Branch (stock goes here) | Magasin (le stock va ici) | Sucursal (aquí entran las existencias)
— none — | — aucun — | — ninguno —
Supplier invoice no. | N° de facture du fournisseur | N.º de factura del proveedor
Items | Articles | Artículos
Unit cost | Coût unitaire | Coste unitario
+ Item | + Article | + Artículo
How was it paid | Comment était-ce payé | Cómo se pagó
Amount paid now | Montant payé maintenant | Importe pagado ahora
full amount | montant total | importe total
Add at least one item with a quantity | Ajoutez au moins un article avec une quantité | Añada al menos un artículo con cantidad
Purchase recorded — stock updated | Achat enregistré, stock mis à jour | Compra registrada, existencias actualizadas
Choose item… | Choisir un article… | Elegir artículo…
Qty | Qté | Cant.
Cost | Coût | Coste
Amount paid so far | Montant déjà payé | Importe pagado hasta ahora
Update payment | Mettre à jour le paiement | Actualizar pago
Payment updated | Paiement mis à jour | Pago actualizado
+ Branch | + Magasin | + Sucursal
Main | Principal | Principal
WhatsApp | WhatsApp | WhatsApp
New branch | Nouveau magasin | Nueva sucursal
Active (main branch is always active) | Actif (le magasin principal est toujours actif) | Activa (la sucursal principal siempre está activa)
Active — cashiers can start sessions here | Actif : les caissiers peuvent y ouvrir une session | Activa: los cajeros pueden abrir sesión aquí
Branch saved | Magasin enregistré | Sucursal guardada
+ Add staff by email | + Ajouter un employé par e-mail | + Añadir personal por correo
Add a cashier or manager by their email. If they already have an account they get access right away; otherwise they get access as soon as they sign up on the cashier page with that email. | Ajoutez un caissier ou un gérant par son e-mail. S'il a déjà un compte, il a accès tout de suite ; sinon, dès qu'il s'inscrit sur la page de caisse avec cet e-mail. | Añada un cajero o gerente por su correo. Si ya tiene cuenta, accede enseguida; si no, en cuanto se registre en la página de caja con ese correo.
Waiting for sign-up | En attente d'inscription | Pendientes de registro
Role | Rôle | Función
Deactivated | Désactivé | Desactivado
Deactivate | Désactiver | Desactivar
Activate | Activer | Activar
Activated | Activé | Activado
Edit | Modifier | Editar
Added | Ajouté | Añadido
No pending invitations. | Aucune invitation en attente. | Sin invitaciones pendientes.
Invitation removed | Invitation retirée | Invitación eliminada
Cashier — sells only | Caissier : vente uniquement | Cajero: solo vende
Manager — portal + selling | Gérant : gestion + vente | Gerente: gestión + ventas
Add staff | Ajouter un employé | Añadir personal
Can work at | Peut travailler à | Puede trabajar en
Saved | Enregistré | Guardado
Added — they can sign in now | Ajouté : la personne peut se connecter maintenant | Añadido: ya puede iniciar sesión
Invited — they get access when they sign up with this email | Invité : accès dès l'inscription avec cet e-mail | Invitado: tendrá acceso al registrarse con este correo
VAT registration no. (on receipts) | N° de TVA (sur les tickets) | N.º de IVA (en los recibos)
VAT changes apply to new orders only. Past orders keep the VAT they were sold with. | Les changements de TVA s'appliquent aux nouvelles commandes. Les anciennes gardent leur TVA. | Los cambios de IVA se aplican solo a pedidos nuevos. Los anteriores conservan su IVA.
Changing the currency changes only its sign. It does not convert your prices or past orders. | Changer la devise change seulement son symbole. Vos prix et vos anciennes commandes ne sont pas convertis. | Cambiar la moneda solo cambia su símbolo. No convierte sus precios ni los pedidos anteriores.
Save settings | Enregistrer les paramètres | Guardar ajustes
Settings saved | Paramètres enregistrés | Ajustes guardados
Turn on notifications | Activer les notifications | Activar notificaciones
Sold out now | Épuisé en ce moment | Agotado ahora
Since | Depuis | Desde
Back on sale | De nouveau en vente | De nuevo a la venta
Everything is available. | Tout est disponible. | Todo está disponible.
What | Quoi | Qué
New | Nouveau | Nuevo
By | Par | Por
No alerts yet. | Aucune alerte. | Aún no hay alertas.
Products | Produits | Productos
Categories | Catégories | Categorías
Add-ons | Suppléments | Extras
Add-on | Supplément | Extra
+ Category | + Catégorie | + Categoría
Hidden | Masqué | Oculto
No categories yet. | Aucune catégorie. | Aún no hay categorías.
+ Add-on | + Supplément | + Extra
Price | Prix | Precio
No add-ons yet. Add options like tomato, onion or jalapeño. | Aucun supplément. Ajoutez par exemple tomate, oignon ou piment. | Aún no hay extras. Añada por ejemplo tomate, cebolla o jalapeño.
☷ Table | ☷ Tableau | ☷ Tabla
☰ List | ☰ Liste | ☰ Lista
▦ Grid | ▦ Grille | ▦ Cuadrícula
▣ Large | ▣ Grand | ▣ Grande
Cashier and e-menu | Caisse et e-menu | Caja y e-menú
Cashier menu | Menu de caisse | Menú de caja
E-menu | E-menu | E-menú
Cashier only | Caisse uniquement | Solo caja
E-menu only | E-menu uniquement | Solo e-menú
Not shown anywhere | Affiché nulle part | No se muestra
Not shown | Non affiché | No se muestra
+ Product | + Produit | + Producto
Export Excel | Exporter Excel | Exportar Excel
Import Excel | Importer Excel | Importar Excel
All categories | Toutes les catégories | Todas las categorías
Product | Produit | Producto
Category | Catégorie | Categoría
Calories | Calories | Calorías
On sale | En vente | A la venta
No category | Sans catégorie | Sin categoría
No products match. | Aucun produit ne correspond. | Ningún producto coincide.
No products yet. Add one, or press Import Excel to load the whole menu. | Aucun produit. Ajoutez-en un, ou appuyez sur Importer Excel pour charger tout le menu. | Aún no hay productos. Añada uno o pulse Importar Excel para cargar todo el menú.
Working… | En cours… | Procesando…
Excel tools didn't load. Check your internet and try again. | Les outils Excel ne se sont pas chargés. Vérifiez votre internet et réessayez. | Las herramientas de Excel no se cargaron. Compruebe su internet e inténtelo de nuevo.
Choose an .xlsx file. For an older .xls or a CSV: open it in Excel, then Save As → Excel Workbook (.xlsx). | Choisissez un fichier .xlsx. Pour un ancien .xls ou un CSV : ouvrez-le dans Excel, puis Enregistrer sous → Classeur Excel (.xlsx). | Elija un archivo .xlsx. Si es un .xls antiguo o un CSV: ábralo en Excel y use Guardar como → Libro de Excel (.xlsx).
This file is too large. The limit is 5 MB. | Ce fichier est trop grand. La limite est de 5 Mo. | Este archivo es demasiado grande. El límite es 5 MB.
This file can't be read. Open it in Excel and save it again as .xlsx. | Ce fichier ne peut pas être lu. Ouvrez-le dans Excel et enregistrez-le à nouveau en .xlsx. | Este archivo no se puede leer. Ábralo en Excel y guárdelo de nuevo como .xlsx.
No “Name” and “Price” columns found. Press Export Excel to get a file with the right columns. | Colonnes « Name » et « Price » introuvables. Appuyez sur Exporter Excel pour obtenir un fichier avec les bonnes colonnes. | No se encontraron las columnas «Name» y «Price». Pulse Exportar Excel para obtener un archivo con las columnas correctas.
Import up to 5,000 rows at a time. | Importez 5 000 lignes au maximum à la fois. | Importe hasta 5.000 filas cada vez.
Check before importing | Vérifiez avant d'importer | Revise antes de importar
Import add-ons | Importer les suppléments | Importar extras
Details | Détails | Detalles
Nothing to import. | Rien à importer. | Nada que importar.
Edit category | Modifier la catégorie | Editar categoría
New category | Nouvelle catégorie | Nueva categoría
Display order | Ordre d'affichage | Orden de visualización
Show on menu | Afficher dans le menu | Mostrar en el menú
Category saved | Catégorie enregistrée | Categoría guardada
Edit add-on | Modifier le supplément | Editar extra
New add-on | Nouveau supplément | Nuevo extra
Jalapeño | Fromage | Queso
Extra price (0 = free) | Prix en plus (0 = gratuit) | Precio extra (0 = gratis)
Available | Disponible | Disponible
Add-on saved | Supplément enregistré | Extra guardado
New product | Nouveau produit | Nuevo producto
Calories (kcal) | Calories (kcal) | Calorías (kcal)
Picture on the cashier screen | Image sur l'écran de caisse | Imagen en la pantalla de caja
Description | Description | Descripción
Show on cashier menu | Afficher dans le menu de caisse | Mostrar en el menú de caja
Show on e-menu | Afficher dans l'e-menu | Mostrar en el e-menú
Show on the cashier menu | Afficher dans le menu de caisse | Mostrar en el menú de caja
Show on the e-menu | Afficher dans l'e-menu | Mostrar en el e-menú
This is a combo (made of other products) | C'est une formule (composée d'autres produits) | Es un combo (formado por otros productos)
Sizes | Tailles | Tamaños
Optional. The cashier sees one card and taps the size. Use any names: Small, Medium, Large, Family… | Facultatif. Le caissier voit une seule carte et touche la taille. Choisissez les noms : Petit, Moyen, Grand, Familial… | Opcional. El cajero ve una sola tarjeta y toca el tamaño. Use los nombres que quiera: Pequeño, Mediano, Grande, Familiar…
Size | Taille | Tamaño
+ Size | + Taille | + Tamaño
Add-ons the cashier can choose | Suppléments que le caissier peut choisir | Extras que el cajero puede elegir
No add-ons yet — create them in the Add-ons tab. | Aucun supplément. Créez-les dans l'onglet Suppléments. | Aún no hay extras. Créelos en la pestaña Extras.
Combo contents | Contenu de la formule | Contenido del combo
+ Item in combo | + Article dans la formule | + Producto en el combo
Recipe — what one unit uses from inventory | Recette : ce qu'une unité utilise de l'inventaire | Receta: lo que una unidad usa del inventario
Each size has its own recipe. Open another size from the menu list to change its recipe. | Chaque taille a sa propre recette. Ouvrez une autre taille depuis la liste du menu pour modifier la sienne. | Cada tamaño tiene su receta. Abra otro tamaño desde la lista del menú para cambiar la suya.
Stock is deducted automatically on every sale. | Le stock est déduit automatiquement à chaque vente. | Las existencias se descuentan automáticamente en cada venta.
Stock is deducted automatically on every sale. For combos, the items' own recipes are used too. | Le stock est déduit automatiquement à chaque vente. Pour les formules, les recettes des articles sont aussi utilisées. | Las existencias se descuentan automáticamente en cada venta. En los combos también se usan las recetas de sus productos.
+ Ingredient | + Ingrédient | + Ingrediente
Add at least one item to the combo | Ajoutez au moins un article à la formule | Añada al menos un producto al combo
An ingredient is listed twice | Un ingrédient figure deux fois | Un ingrediente está repetido
A combo item is listed twice | Un article de la formule figure deux fois | Un producto del combo está repetido
Add at least two sizes, or remove them all | Ajoutez au moins deux tailles, ou retirez-les toutes | Añada al menos dos tamaños o quítelos todos
Write a name for every size, without brackets | Donnez un nom à chaque taille, sans parenthèses | Escriba un nombre para cada tamaño, sin paréntesis
Write a price for every size | Indiquez un prix pour chaque taille | Escriba un precio para cada tamaño
A size is listed twice | Une taille figure deux fois | Un tamaño está repetido
Nothing was saved | Rien n'a été enregistré | No se guardó nada
Product saved | Produit enregistré | Producto guardado
Remove this size | Retirer cette taille | Quitar este tamaño
Choose product… | Choisir un produit… | Elegir producto…
Choose inventory item… | Choisir un article d'inventaire… | Elegir artículo de inventario…
Quantity per unit | Quantité par unité | Cantidad por unidad
Not allowed | Action non autorisée | Acción no permitida
Not allowed for this business | Action non autorisée pour ce commerce | Acción no permitida para este negocio
Order is empty | La commande est vide | El pedido está vacío
Order not found | Commande introuvable | Pedido no encontrado
Card amount must be between 0 and the total | Le montant par carte doit être entre 0 et le total | El importe con tarjeta debe estar entre 0 y el total
Enter a valid email | Indiquez un e-mail valide | Indique un correo válido
Enter the cash counted in the drawer | Indiquez les espèces comptées dans le tiroir | Indique el efectivo contado en el cajón
Open a shift before selling | Ouvrez une session avant de vendre | Abra una sesión de caja antes de vender
Start a session first | Ouvrez d'abord une session | Primero abra una sesión de caja
You already have an open shift at another branch. Close it first. | Vous avez déjà une session ouverte dans un autre magasin. Fermez-la d'abord. | Ya tiene una sesión abierta en otra sucursal. Ciérrela primero.
You are assigned to another branch | Vous êtes affecté à un autre magasin | Está asignado a otra sucursal
This order is cancelled | Cette commande est annulée | Este pedido está cancelado
This order was already changed. Open it again to see it as it is now | Cette commande a déjà été modifiée. Rouvrez-la pour voir son état actuel | Este pedido ya fue modificado. Ábralo de nuevo para ver cómo está ahora
This session has already ended | Cette session est déjà fermée | Esta sesión ya terminó
This session has ended | Cette session est fermée | Esta sesión terminó
Your account is not active for this business | Votre compte n'est pas actif pour ce commerce | Su cuenta no está activa en este negocio
That person is the owner | Cette personne est le propriétaire | Esa persona es el propietario
Branch not found | Magasin introuvable | Sucursal no encontrada
Branch not found or inactive | Magasin introuvable ou inactif | Sucursal no encontrada o inactiva
This business already has products | Ce commerce a déjà des produits | Este negocio ya tiene productos
Time zone not valid | Fuseau horaire non valide | Zona horaria no válida
the cashier screen | l'écran de caisse | la pantalla de caja
the Accountant view | la vue Comptable | la vista Contable
VAT number (Business settings) | n° de TVA (Paramètres) | n.º de IVA (Ajustes)
address (Branches) | adresse (Magasins) | dirección (Sucursales)
phone (Branches) | téléphone (Magasins) | teléfono (Sucursales)
Former staff | Ancien employé | Antiguo empleado
Preparing | En préparation | En preparación
kcal | kcal | kcal
`;

// ---------- texts with a name or a number inside: [English, French, Spanish] ----------
// $1 is copied as it is; ~1 is translated too.
const PATTERNS = [
  [/^(On sale|Show on the cashier menu|Show on the e-menu): (.+)$/, "~1 : $2", "~1: $2"],
  [/^(.+) kcal$/, "$1 kcal", "$1 kcal"],
  [/^VAT ([\d.]+)% ?\(included\)$/, "TVA $1 % (comprise)", "IVA $1 % (incluido)"],
  [/^VAT ([\d.]+)%$/, "TVA $1 %", "IVA $1 %"],
  [/^VAT number \(Business settings\), (.+)$/, "n° de TVA (Paramètres), ~1", "n.º de IVA (Ajustes), ~1"],
  [/^address \(Branches\), (.+)$/, "adresse (Magasins), ~1", "dirección (Sucursales), ~1"],
  [/^This account has no access to store (\d*)\. Check the number, or ask your manager\.$/, "Ce compte n'a pas accès au magasin $1. Vérifiez le numéro ou demandez à votre gérant.", "Esta cuenta no tiene acceso a la tienda $1. Compruebe el número o pregunte a su gerente."],
  [/^Your session at (.+) is still open\. End it before you open another store\.$/, "Votre session à $1 est encore ouverte. Fermez-la avant d'ouvrir un autre magasin.", "Su sesión en $1 sigue abierta. Ciérrela antes de abrir otra tienda."],
  [/^Your account is (\w+), so it can't open (.+?)\. Choose “(\w+)” and sign in again\.$/, "Votre compte est « ~1 » et ne peut pas ouvrir : ~2. Choisissez « ~3 » et reconnectez-vous.", "Su cuenta es «~1» y no puede abrir: ~2. Elija «~3» e inicie sesión de nuevo."],
  [/^Your account is (\w+), so it can't open (.+)\.$/, "Votre compte est « ~1 » et ne peut pas ouvrir : ~2.", "Su cuenta es «~1» y no puede abrir: ~2."],
  [/^Business created, but the sample menu failed: (.+)$/, "Commerce créé, mais le menu d'exemple a échoué : ~1", "Negocio creado, pero el menú de ejemplo falló: ~1"],
  [/^(.+) · session since (.+)$/, "$1 · session depuis $2", "$1 · sesión desde $2"],
  [/^Not available in this size: (.+)$/, "Non disponible dans cette taille : $1", "No disponible en este tamaño: $1"],
  [/^Change to give: (.+)$/, "Monnaie à rendre : $1", "Cambio a devolver: $1"],
  [/^Total: (.*)$/, "Total : $1", "Total: $1"],
  [/^Low stock: (.+)$/, (m) => "Stock bas : " + m[1].replace(/ left\)/g, ")"), (m) => "Existencias bajas: " + m[1].replace(/ left\)/g, ")")],
  [/^\(alert at (.+)\)$/, "(alerte à $1)", "(alerta en $1)"],
  [/^Started (.+) with (.+) in the drawer\.$/, "Ouverte le $1 avec $2 dans le tiroir.", "Abierta el $1 con $2 en el cajón."],
  [/^Session ended at (.+)\.$/, "Session fermée à $1.", "Sesión cerrada a las $1."],
  [/^(\d+) items$/, "$1 articles", "$1 productos"],
  [/^(\d+) orders · paid total (.+)$/, "$1 commandes · total payé $2", "$1 pedidos · total pagado $2"],
  [/^Collect ([\d.]+) in cash$/, "Encaisser $1 en espèces", "Cobrar $1 en efectivo"],
  [/^Give back ([\d.]+) in cash$/, "Rendre $1 en espèces", "Devolver $1 en efectivo"],
  [/^Collect ([\d.]+) by card on the terminal$/, "Encaisser $1 par carte sur le terminal", "Cobrar $1 con tarjeta en el terminal"],
  [/^Refund ([\d.]+) to the card on the terminal$/, "Rembourser $1 sur la carte avec le terminal", "Devolver $1 a la tarjeta en el terminal"],
  [/^((?:Collect|Give back|Refund) .+?)\. ((?:Collect|Give back|Refund) .+)$/, "~1. ~2", "~1. ~2"],
  [/^Collect ([\d.]+)$/, "Encaisser $1", "Cobrar $1"],
  [/^Give back ([\d.]+)$/, "Rendre $1", "Devolver $1"],
  [/^Change order #(\d+)$/, "Modifier la commande n° $1", "Cambiar pedido n.º $1"],
  [/^Changing order #(\d+)$/, "Modification de la commande n° $1", "Cambiando el pedido n.º $1"],
  [/^Order #(\d+) cancelled$/, "Commande n° $1 annulée", "Pedido n.º $1 cancelado"],
  [/^Order #(\d+) changed$/, "Commande n° $1 modifiée", "Pedido n.º $1 modificado"],
  [/^Order #(\d+)$/, "Commande n° $1", "Pedido n.º $1"],
  [/^New total (.+)$/, "Nouveau total $1", "Nuevo total $1"],
  [/^Removing (\d+) of (\d+)$/, "Retrait de $1 sur $2", "Quitando $1 de $2"],
  [/^Total ([\d.,]+) → ?(.*)$/, "Total $1 → $2", "Total $1 → $2"],
  [/^Total (.+)$/, "Total $1", "Total $1"],
  [/^(Removed .+?) \/ (.+)$/, "~1 / ~2", "~1 / ~2"],
  [/^(Added .+?) \/ (.+)$/, "~1 / ~2", "~1 / ~2"],
  [/^(Removed .+?); (Added .+)$/, "~1 ; ~2", "~1; ~2"],
  [/^Removed (.+) \(([^()]+)\)$/, "Retiré $1 (~2)", "Quitado $1 (~2)"],
  [/^Removed (.+)$/, "Retiré $1", "Quitado $1"],
  [/^Added (\d.*)$/, "Ajouté $1", "Añadido $1"],
  [/^− Removed (.+)$/, "− Retiré $1", "− Quitado $1"],
  [/^＋ Added (.+)$/, "＋ Ajouté $1", "＋ Añadido $1"],
  [/^· already made, counted as waste$/, "· déjà préparé, compté en perte", "· ya preparado, contado como merma"],
  [/^· not made, back to stock$/, "· pas préparé, retour au stock", "· sin preparar, vuelve a existencias"],
  [/^· cash ([+−][\d.,]+)(?: · card ([+−][\d.,]+))?$/, (m) => `· espèces ${m[1]}${m[2] ? ` · carte ${m[2]}` : ""}`, (m) => `· efectivo ${m[1]}${m[2] ? ` · tarjeta ${m[2]}` : ""}`],
  [/^· card ([+−][\d.,]+)$/, "· carte $1", "· tarjeta $1"],
  [/^Sold out: (.+)$/, "Épuisé : $1", "Agotado: $1"],
  [/^(.+) is sold out\. Management is notified\.$/, "$1 est épuisé. La gestion est prévenue.", "$1 está agotado. Se avisó a gestión."],
  [/^(.+) is back on sale$/, "$1 est de nouveau en vente", "$1 está de nuevo a la venta"],
  [/^(.+) has an item inside it that is sold out$/, "$1 contient un article épuisé", "$1 contiene un producto agotado"],
  [/^(.+) is in the current order\. Remove it before payment\.$/, "$1 est dans la commande en cours. Retirez-le avant le paiement.", "$1 está en el pedido actual. Quítelo antes de cobrar."],
  [/^New online order (.+)$/, "Nouvelle commande en ligne $1", "Nuevo pedido en línea $1"],
  [/^Online orders can't load: (.+)$/, "Les commandes en ligne ne se chargent pas : ~1", "Los pedidos en línea no se cargan: ~1"],
  [/^(New|Preparing|Ready) · paid (.+) ·$/, "~1 · payée $2 ·", "~1 · pagado $2 ·"],
  [/^Order note: (.+)$/, "Note de la commande : $1", "Nota del pedido: $1"],
  [/^The change is saved, but the receipt didn't print: (.+)$/, "La modification est enregistrée, mais le ticket ne s'est pas imprimé : ~1", "El cambio se guardó, pero el recibo no se imprimió: ~1"],
  [/^(\S+@\S+) · (\w+)$/, "$1 · ~2", "$1 · ~2"],
  [/^(\S+@\S+) · (\w+) · Store (\d+)$/, "$1 · ~2 · Magasin $3", "$1 · ~2 · Tienda $3"],
  [/^(owner|manager|accountant|cashier)$/, (m) => ({ owner: "propriétaire", manager: "gérant", accountant: "comptable", cashier: "caissier" }[m[1]]), (m) => ({ owner: "propietario", manager: "gerente", accountant: "contable", cashier: "cajero" }[m[1]])],
  [/^(.+) \(inactive\)$/, "$1 (inactif)", "$1 (inactiva)"],
  [/^(\d+) cancelled$/, "$1 annulée(s)", "$1 cancelado(s)"],
  [/^net ([\d.,]+)$/, "hors taxe $1", "sin impuesto $1"],
  [/^card ([\d.,]+)$/, "carte $1", "tarjeta $1"],
  [/^unpaid ([\d.,]+)$/, "non payé $1", "sin pagar $1"],
  [/^cash ([\d.,]+) · card ([\d.,]+)$/, "espèces $1 · carte $2", "efectivo $1 · tarjeta $2"],
  [/^Paid by (.+)$/, "Payé par ~1", "Pagado con ~1"],
  [/^(\+[\d.,]+) over$/, "$1 en trop", "$1 de más"],
  [/^(−[\d.,]+) short$/, "$1 manquant", "$1 de menos"],
  [/^Cancel order #(\d+)\? Stock will be returned\.$/, "Annuler la commande n° $1 ? Le stock sera remis.", "¿Cancelar el pedido n.º $1? Se devolverán las existencias."],
  [/^Sample order\. Not filled in yet: (.+)\.$/, "Commande d'exemple. Pas encore rempli : ~1.", "Pedido de ejemplo. Falta por rellenar: ~1."],
  [/^Edit (.+)$/, "Modifier $1", "Editar $1"],
  [/^Adjust (.+)$/, "Ajuster $1", "Ajustar $1"],
  [/^(.+) · now (.+)$/, "$1 · actuellement $2", "$1 · ahora $2"],
  [/^Quantity \((.+)\)$/, "Quantité ($1)", "Cantidad ($1)"],
  [/^(.+) — history$/, "$1 : historique", "$1: historial"],
  [/^(.+) · last 100 movements$/, "$1 · 100 derniers mouvements", "$1 · últimos 100 movimientos"],
  [/^Based on the last 14 days of sales at (.+), enough for the next 2 days\. Change the quantities, then print\.$/, "D'après les ventes des 14 derniers jours à $1, pour les 2 prochains jours. Modifiez les quantités, puis imprimez.", "Según las ventas de los últimos 14 días en $1, para los próximos 2 días. Cambie las cantidades e imprima."],
  [/^Date: (\S+) · Supplier:$/, "Date : $1 · Fournisseur :", "Fecha: $1 · Proveedor:"],
  [/^Date: (\S+)$/, "Date : $1", "Fecha: $1"],
  [/^(\d+) purchases · total (.+) · paid (.+) · remaining (.+)$/, "$1 achats · total $2 · payé $3 · reste $4", "$1 compras · total $2 · pagado $3 · pendiente $4"],
  [/^Purchase (#.+ )?— no supplier$/, (m) => `Achat ${m[1] || ""}: sans fournisseur`, (m) => `Compra ${m[1] || ""}: sin proveedor`],
  [/^Purchase (#.+ )?— (.+)$/, (m) => `Achat ${m[1] || ""}: ${m[2]}`, (m) => `Compra ${m[1] || ""}: ${m[2]}`],
  [/^· remaining (.+)$/, "· reste $1", "· pendiente $1"],
  [/^Deactivate (.+)\? They will not be able to sign in to sell\.$/, "Désactiver $1 ? Cette personne ne pourra plus se connecter pour vendre.", "¿Desactivar $1? No podrá iniciar sesión para vender."],
  [/^Photo not uploaded: (.+)$/, "Photo non envoyée : ~1", "Foto no subida: ~1"],
  [/^Price \((.+)\)$/, "Prix ($1)", "Precio ($1)"],
  [/^Recipe of (.+) — what one unit uses from inventory$/, "Recette de $1 : ce qu'une unité utilise de l'inventaire", "Receta de $1: lo que una unidad usa del inventario"],
  [/^To remove (.+), open another size of this product and remove it there$/, "Pour retirer $1, ouvrez une autre taille de ce produit et retirez-la depuis celle-ci", "Para quitar $1, abra otro tamaño de este producto y quítelo allí"],
  [/^Take (.+) off the menu\? Old orders keep it\.$/, "Retirer $1 du menu ? Les anciennes commandes le gardent.", "¿Quitar $1 del menú? Los pedidos antiguos lo conservan."],
  [/^Import (\d+) products?$/, "Importer $1 produit(s)", "Importar $1 producto(s)"],
  [/^Menu imported: (\d+) new, (\d+) changed$/, "Menu importé : $1 nouveau(x), $2 modifié(s)", "Menú importado: $1 nuevo(s), $2 modificado(s)"],
  [/^new · ?$/, "nouveau(x) ·", "nuevo(s) ·"],
  [/^changed · (\d+) already the same( ·)?$/, (m) => `modifié(s) · ${m[1]} déjà identique(s)${m[2] || ""}`, (m) => `modificado(s) · ${m[1]} ya igual(es)${m[2] || ""}`],
  [/^new categor(?:y|ies)( ·)?$/, (m) => `nouvelle(s) catégorie(s)${m[1] || ""}`, (m) => `categoría(s) nueva(s)${m[1] || ""}`],
  [/^new add-ons$/, "nouveau(x) supplément(s)", "extra(s) nuevo(s)"],
  [/^Add-on prices: (.+)$/, "Prix des suppléments : $1", "Precios de extras: $1"],
  [/^(\d+) rows? with a problem won't be imported:$/, "$1 ligne(s) avec un problème ne seront pas importées :", "$1 fila(s) con problemas no se importarán:"],
  [/^Row (\d+)( \(.+?\))?: (.+)$/, "Ligne $1$2 : ~3", "Fila $1$2: ~3"],
  [/^Add-ons row (\d+) \((.+)\): the price is not a valid number$/, "Suppléments, ligne $1 ($2) : le prix n'est pas un nombre valide", "Extras, fila $1 ($2): el precio no es un número válido"],
  [/^the price is missing$/, "le prix manque", "falta el precio"],
  [/^the name is missing$/, "le nom manque", "falta el nombre"],
  [/^the (?:price|calories|display order) “(.+)” is not a valid number$/, "« $1 » n'est pas un nombre valide", "«$1» no es un número válido"],
  [/^write Yes or No, not “(.+)”$/, "écrivez Yes ou No, pas « $1 »", "escriba Yes o No, no «$1»"],
  [/^the picture link must start with https:\/\/$/, "le lien de l'image doit commencer par https://", "el enlace de la imagen debe empezar por https://"],
  [/^this product is in the file twice\. Only the first row is used$/, "ce produit figure deux fois. Seule la première ligne est utilisée", "este producto está dos veces. Solo se usa la primera fila"],
  [/^more than one product has this name\. Use a file from Export Excel, which has the IDs$/, "plusieurs produits ont ce nom. Utilisez un fichier de Exporter Excel, qui contient les identifiants", "más de un producto tiene este nombre. Use un archivo de Exportar Excel, que incluye los identificadores"],
  [/^this ID isn't in this business\. Clear the ID cell to add it as a new product$/, "cet identifiant n'est pas dans ce commerce. Videz la cellule ID pour l'ajouter comme nouveau produit", "este identificador no es de este negocio. Vacíe la celda ID para añadirlo como producto nuevo"],
  [/^add-on not found: (.+)\. Add it to the Add-ons sheet$/, "supplément introuvable : $1. Ajoutez-le dans la feuille Add-ons", "extra no encontrado: $1. Añádalo en la hoja Add-ons"],
  [/^Product not available: (.+)$/, "Produit non disponible : $1", "Producto no disponible: $1"],
  [/^You can return up to (.+) of (.+)$/, "Vous pouvez retourner au maximum $1 de $2", "Puede devolver como máximo $1 de $2"],
  [/^duplicate key value .+$/, "Cette valeur existe déjà", "Ese valor ya existe"],
];

// =====================================================================
const Lang = {
  cur: "en",
  list: [["en", "us", "English"], ["es", "es", "Español"], ["fr", "fr", "Français"], ["ar", "sa", "العربية"]],
  ready: ["en", "es", "fr"], // Arabic: soon
  words: null,
  locale: () => (Lang.cur === "en" ? [] : Lang.cur), // how dates are written
  load() {
    Lang.words = new Map(WORDS.trim().split("\n").map((l) => { const [en, fr, es] = l.split(" | "); return [en, { fr, es }]; }));
  },
  // one text; null when there is no translation
  find(text, lang) {
    if (!Lang.words) Lang.load();
    // the screens add Arabic after some texts ("Store ID · رقم المتجر"): the translation replaces both
    const s = text.replace(/\s+/g, " ").trim().replace(/ · [\u0600-\u06FF][^A-Za-z]*?( ›)?$/, "$1");
    const next = s.endsWith(" ›"), key = next ? s.slice(0, -2) : s;
    const w = Lang.words.get(key);
    if (w) return w[lang] + (next ? " ›" : "");
    for (const [re, fr, es] of PATTERNS) {
      const m = re.exec(s);
      if (!m) continue;
      const to = lang === "fr" ? fr : es;
      return typeof to === "function" ? to(m) : to.replace(/([$~])(\d)/g, (_, k, n) => (k === "~" ? Lang.find(m[n] || "", lang) ?? m[n] : m[n] || ""));
    }
    return null;
  },

  // ---------- the page ----------
  // names typed by the shop, and printed receipts
  SKIP: ".rcpt, #receipt, script, style, svg, textarea, datalist, .product .n, .product .ar, .size, .old-line .ar, .cat-h, #tb-biz, #tb-branch, #side-biz, #cats [data-cat]:not([data-cat=all]), #shift-biz, .js-email, .langs",
  was: new WeakMap(), // text or element -> its English, to change language without reloading
  put(owner, k, value, set) {
    const seen = Lang.was.get(owner) || {};
    const en = seen[k] && seen[k].out === value ? seen[k].en : value;
    const t = Lang.cur === "en" ? null : Lang.find(en, Lang.cur);
    const out = t === null ? en : en.match(/^\s*/)[0] + t + (/\s$/.test(en) ? " " : "");
    if (t !== null) { seen[k] = { en, out }; Lang.was.set(owner, seen); }
    if (out !== value) set(out);
  },
  text(n) { if (n.nodeValue.trim() && n.parentElement && !n.parentElement.closest(Lang.SKIP)) Lang.put(n, "t", n.nodeValue, (v) => (n.nodeValue = v)); },
  attrs(el) {
    for (const a of ["placeholder", "title", "aria-label"]) if (el.hasAttribute(a) && !el.closest(".langs")) Lang.put(el, a, el.getAttribute(a), (v) => el.setAttribute(a, v));
  },
  apply(root) {
    if (root.nodeType === 3) return Lang.text(root);
    if (root.nodeType !== 1) return;
    const w = document.createTreeWalker(root, 5);
    for (let n = root; n; n = w.nextNode()) n.nodeType === 3 ? Lang.text(n) : Lang.attrs(n);
  },
  watch: null,
  set(lang, remember = true) {
    if (!Lang.ready.includes(lang)) lang = "en";
    if (remember) try { localStorage.setItem("pos_lang", lang); } catch {}
    const same = lang === Lang.cur;
    Lang.cur = lang;
    document.documentElement.lang = lang;
    Lang.draw();
    if (same) return;
    Lang.apply(document.body || document.documentElement);
    if (Lang.watch) return;
    Lang.watch = new MutationObserver((list) => {
      if (Lang.cur === "en") return;
      for (const m of list) {
        if (m.type === "childList") m.addedNodes.forEach(Lang.apply);
        else if (m.type === "characterData") Lang.text(m.target);
        else Lang.attrs(m.target);
      }
    });
    Lang.watch.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["placeholder", "title", "aria-label"] });
  },
  // the flags
  draw() {
    document.querySelectorAll(".js-langs").forEach((box) => {
      box.innerHTML = Lang.list.map(([code, flag, name]) => {
        const on = Lang.ready.includes(code);
        return `<button type="button" data-lang="${code}" class="${code === Lang.cur ? "on" : ""}" ${on ? "" : "disabled"} aria-pressed="${code === Lang.cur}">
          <img src="flags/${flag}.svg" alt="" width="32" height="24" /><span>${name}</span>${on ? "" : `<small>${T("Soon")}</small>`}</button>`;
      }).join("");
      box.querySelectorAll("button:not([disabled])").forEach((b) => (b.onclick = () => Lang.set(b.dataset.lang)));
    });
  },
};
const T = (s) => (Lang.cur === "en" ? s : Lang.find(String(s), Lang.cur) ?? s);

// the browser's own question windows
for (const k of ["alert", "confirm", "prompt"]) {
  const own = window[k].bind(window);
  window[k] = (msg, ...more) => own(T(msg), ...more);
}
document.addEventListener("DOMContentLoaded", () => {
  let saved = "en";
  try { saved = localStorage.getItem("pos_lang") || "en"; } catch {}
  Lang.set(saved, false);
});
