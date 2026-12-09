# System Nexa 2

Pilotez depuis Gladys les prises, récepteurs encastrés et variateurs Wi-Fi
Nexa de la gamme **System Nexa 2**, par leur API locale : ni compte Nexa, ni
cloud, des états mis à jour en direct.

| Modèle | Appareil           | Dans Gladys                          |
| ------ | ------------------ | ------------------------------------ |
| WPR-01 | Prise              | Interrupteur (marche/arrêt)          |
| WPO-01 | Prise d'extérieur  | Interrupteur (marche/arrêt)          |
| WBR-01 | Récepteur encastré | Interrupteur (marche/arrêt)          |
| WPD-01 | Prise variateur    | Lumière (marche/arrêt et luminosité) |
| WBD-01 | Variateur encastré | Lumière (marche/arrêt et luminosité) |

> **Développée sans le matériel : vos retours sont les bienvenus.** Cette
> intégration a été construite à partir de la documentation officielle de
> l'API Nexa et testée contre un appareil simulé qui répond comme lui (HTTP et
> WebSocket), avec les réponses enregistrées par la bibliothèque python-sn2
> qu'utilise Home Assistant. Dites-nous comment elle marche chez vous :
> https://github.com/guim31/gladys-nexa/issues

## Ce qu'il vous faut

- Gladys 5.1 ou plus récent.
- Des appareils System Nexa 2 installés avec l'application Nexa Home, sur le
  même réseau local que Gladys (Wi-Fi 2,4 GHz).
- Un micrologiciel récent (0.9.5 ou plus ; mise à jour dans l'application
  Nexa Home).
- La « sécurité locale renforcée » désactivée dans l'application Nexa Home
  (les appareils des utilisateurs de Home Assistant répondent sans clé).

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis installez **System Nexa 2**
   depuis le store (ou **Installer depuis GitHub** avec
   `https://github.com/guim31/gladys-nexa`).
2. Ouvrez l'onglet **Découverte** : les appareils du réseau sont trouvés seuls
   (mDNS, relayé par Gladys). Ajoutez ceux que vous voulez.
3. Un appareil n'est pas trouvé (autre sous-réseau, mDNS filtré) ? Saisissez
   son adresse IP dans **Adresses IP des appareils Nexa**, puis lancez
   **Rechercher les appareils Nexa**. Donnez-lui une adresse fixe dans votre
   box.

Réglages :

- **Adresses IP des appareils Nexa** : facultatif, séparées par des virgules ;
  `:port` seulement si l'appareil n'écoute pas sur le port 3000.
- **Intervalle de secours** : les états arrivent en direct, par un WebSocket
  par appareil ajouté. Si cette connexion tombe, l'appareil est lu en HTTP à
  ce rythme jusqu'à son retour (10 s, 30 s, 1 min ou 5 min).
- **Langue des noms de fonctionnalités** : utilisée à l'ajout d'un appareil.

## Les appareils dans Gladys

Chaque appareil ajouté a :

- **Marche/arrêt** : la sortie. Sur un variateur, l'allumer le ramène à son
  dernier niveau.
- **Luminosité** (variateurs seulement) : de 0 à 100 %. Un variateur éteint
  garde sa luminosité dans Gladys : vous voyez le niveau auquel il reviendra.
- **Signal Wi-Fi (dBm)** : en lecture seule, relu toutes les 30 minutes ; vers
  -50 c'est excellent, sous -80 l'appareil peut décrocher.

Le nom de l'appareil est celui donné dans l'application Nexa Home ;
renommez-le dans Gladys si vous voulez. Un appui sur le bouton de l'appareil,
une télécommande 433 MHz ou l'application Nexa arrivent dans Gladys en moins
d'une seconde. Le badge de chaque appareil indique s'il répond (local) ou non
(injoignable).

Aucun modèle System Nexa 2 ne mesure la puissance ni l'énergie : il n'y a pas
de telle fonctionnalité.

## Widget de tableau de bord

**Appareils Nexa** : tous les appareils Nexa d'un coup d'œil, avec leur état
(allumé, éteint, niveau du variateur, ne répond pas), et un bouton **Tout
éteindre** (avec confirmation) pour quand vous partez ou allez vous coucher.

Réglages du widget : **Appareils affichés** (vide pour tous, 10 au plus) et
**Afficher le bouton Tout éteindre**.

## Scènes

### Déclencheurs

- **Un appareil Nexa ne répond plus** : plus de contact avec l'appareil depuis
  90 secondes (débranché, coupure de courant, Wi-Fi perdu). Filtre facultatif
  sur l'appareil ; la variable `name` contient son nom.
- **Un appareil Nexa répond de nouveau** : l'appareil revient après une
  absence.

Rien ne se déclenche pour un appareil déjà injoignable au démarrage de
l'intégration.

### Actions

- **Inverser un appareil Nexa** : l'éteint s'il est allumé, l'allume s'il est
  éteint. Sortie : `on`.
- **Verrouiller le bouton d'un appareil Nexa** : verrouille ou déverrouille le
  bouton de l'appareil ; Gladys, l'application et les programmations le
  pilotent toujours. Sortie : `locked`.
- **Voyant d'un appareil Nexa** : allume ou éteint le voyant de l'appareil.
  Sortie : `led_on`.

Allumer, éteindre ou régler un niveau passe par l'action de scène habituelle
de Gladys sur ses fonctionnalités.

### Idées de scènes

- Au coucher : **Voyant d'un appareil Nexa** éteint dans la chambre, rallumé
  le matin.
- Enfants à la maison : **Verrouiller le bouton d'un appareil Nexa** de la
  prise du radiateur.
- **Un appareil Nexa ne répond plus** sur la prise du congélateur : envoyer un
  message.
- Un bouton Zigbee : **Inverser un appareil Nexa** de la lampe du salon.

## Dépannage

- **Pas trouvé dans Découverte** : vérifiez que l'appareil est sur le même
  réseau que Gladys, puis saisissez son adresse IP dans les réglages.
- **« L'appareil refuse le contrôle local »** : désactivez la « sécurité
  locale renforcée » de cet appareil dans l'application Nexa Home.
- **« Ne répond pas »** : l'appareil est débranché, hors de portée du Wi-Fi ou
  a changé d'adresse IP ; l'intégration le recherche en mDNS toutes les 10
  minutes. Une adresse fixe dans la box l'évite.
- **Micrologiciel à mettre à jour** dans le compte rendu de recherche : mettez
  l'appareil à jour dans l'application Nexa Home.
- Journaux : mettez `LOG_LEVEL=debug` sur l'intégration pour voir chaque
  message.

## Limites

- Réseau local seulement : le cloud Nexa n'est jamais utilisé.
- Pas de mesure de puissance ni d'énergie : les appareils ne la font pas.
- Les programmations, les télécommandes 433 MHz et les autres réglages restent
  dans l'application Nexa Home.
- Les appareils en « sécurité locale renforcée » ne sont pas pris en charge.
- Développée sans le matériel (voir plus haut).

Nexa et System Nexa 2 sont des marques de Nexa Trading AB. Cette intégration
n'est ni affiliée ni approuvée par Nexa. Documentation de l'API :
https://docs.systemnexa2.se/api/
