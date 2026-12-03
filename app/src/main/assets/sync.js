/* Akiletour? : synchronisation facultative par groupe (Firebase).
   Tout est inactif tant que l'utilisateur n'active pas la synchro dans l'écran Synchronisation.
   Ce module parle au pont natif AndroidSync (opérations asynchrones + écoutes en direct). */
(function () {
  'use strict';
  var KEY = 'akiletour.sync.v1';
  var PONT = (window.AndroidSync && typeof AndroidSync.appel === 'function') ? AndroidSync : null;

  /* ---- État local de la synchro (jamais de code d'installation après création) ---- */
  var st = null;
  function load() {
    try { st = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { st = null; }
    if (!st || typeof st !== 'object') st = { actif: false };
  }
  function saveSt() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { } }
  load();

  function A() { return window.__akApp; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  /* ---- Appels au pont natif (promesses) ---- */
  var cbs = {}, seq = 0;
  window.__syncRes = function (cb, res) {
    var f = cbs[cb]; if (!f) return; delete cbs[cb]; f(res);
  };
  function appel(action, params) {
    return new Promise(function (resolve) {
      if (!PONT) { resolve({ ok: false, raison: 'indisponible' }); return; }
      var cb = 'c' + (++seq) + '_' + Date.now();
      cbs[cb] = resolve;
      setTimeout(function () { if (cbs[cb]) { delete cbs[cb]; resolve({ ok: false, raison: 'delai' }); } }, 35000);
      try { PONT.appel(cb, action, JSON.stringify(params || {})); }
      catch (e) { delete cbs[cb]; resolve({ ok: false, raison: 'erreur', detail: String(e) }); }
    });
  }

  function activerPont() {
    try { return JSON.parse(PONT.activer(JSON.stringify(st.config))); } catch (e) { return { ok: false, raison: 'illisible' }; }
  }

  /* ---- Codes aléatoires (invitations, installation) : 20 signes, alphabet sans confusion ---- */
  var ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
  /* Codes d'invitation et d'installation, identifiants de groupe et de roue : source
     cryptographique OBLIGATOIRE. Si elle manque, refus explicite plutôt qu'un aléa faible. */
  function codeAleatoire(n) {
    if (!window.crypto || !crypto.getRandomValues) throw new Error('crypto indisponible');
    /* 248 = 8 x 31 : on ignore les octets au-dela pour un tirage uniforme dans l'alphabet. */
    var s = '';
    while (s.length < n) {
      var b = new Uint8Array(n);
      crypto.getRandomValues(b);
      for (var i = 0; i < b.length && s.length < n; i++) if (b[i] < 248) s += ALPHA[b[i] % ALPHA.length];
    }
    return s;
  }
  function codeSur(n) {
    try { return codeAleatoire(n); } catch (e) { A().toast('Cet appareil ne peut pas générer de code sûr : la synchro est impossible ici.'); return null; }
  }

  /* ---- Lecture de la configuration collée (google-services.json, objet simple ou lignes) ---- */
  function lireConfig(texte) {
    var t = String(texte || '').trim();
    if (!t) return null;
    try {
      var j = JSON.parse(t);
      if (j && j.apiKey && j.appId && j.projectId) return emu({ apiKey: j.apiKey, appId: j.appId, projectId: j.projectId });
      if (j && j.project_info && j.project_info.project_id && j.client && j.client[0]) {
        var c = j.client[0], k = c.api_key && c.api_key[0];
        if (k && k.current_key && c.client_info && c.client_info.mobilesdk_app_id)
          return emu({ apiKey: k.current_key, appId: c.client_info.mobilesdk_app_id, projectId: j.project_info.project_id });
      }
    } catch (e) { }
    var g = function (nom) { var m = t.match(new RegExp('(?:' + nom + ')\\s*[=:]\\s*["\']?([A-Za-z0-9_\\-:.]+)')); return m && m[1]; };
    var apiKey = g('apiKey|api_key|current_key'), appId = g('appId|mobilesdk_app_id|app_id'), projectId = g('projectId|project_id');
    if (apiKey && appId && projectId) return emu({ apiKey: apiKey, appId: appId, projectId: projectId });
    /* Trois lignes « nues » (une valeur par ligne, sans nom) : la clé commence par AIza,
       l'ID d'application ressemble à 1:123:android:abc, la ligne restante est l'ID du projet. */
    var lignes = t.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    if (lignes.length === 3) {
      var ck = null, ca = null, cp = null;
      lignes.forEach(function (l) {
        if (/^AIza[0-9A-Za-z_\-]+$/.test(l)) ck = l;
        else if (/^\d+:\d+:android:[0-9a-f]+$/.test(l)) ca = l;
        else if (/^[a-z][a-z0-9\-]*[a-z0-9]$/.test(l)) cp = l;
      });
      if (ck && ca && cp) return emu({ apiKey: ck, appId: ca, projectId: cp });
    }
    return null;
  }
  /* Un projet « demo-* » n'existe que sur l'émulateur Firebase (les vrais projets ne peuvent pas
     porter ce nom) : la bascule vers l'émulateur local ne sert qu'aux essais en CI. */
  function emu(cfg) { if (/^demo-/.test(cfg.projectId)) cfg.emulateur = '10.0.2.2'; return cfg; }

  /* ---- Texte d'une invitation ---- */
  function texteInvitation(code) {
    return 'Akiletour? : invitation au groupe « ' + st.groupe.nom + ' »\n' +
      'Ouvre l\'appli, écran Synchronisation, « Rejoindre un groupe », et colle ce bloc :\n' +
      'akiletour-sync:' + JSON.stringify({ v: 1, config: st.config, gid: st.groupe.id, code: code, nom: st.groupe.nom });
  }
  function lireInvitation(texte) {
    var t = String(texte || '');
    var i = t.indexOf('akiletour-sync:');
    var j = null;
    if (i >= 0) { try { j = JSON.parse(t.slice(i + 15).trim()); } catch (e) { j = null; } }
    if (!j) { var m = t.match(/\{[\s\S]*\}/); if (m) { try { j = JSON.parse(m[0]); } catch (e) { j = null; } } }
    if (j && j.config && j.gid && j.code) return j;
    return null;
  }

  /* ---- Roues : correspondance locale <-> groupe ---- */
  function configPour(t) {
    return {
      theme: t.theme, icon: t.icon, cases: t.cases, mode: t.mode, palV: t.palV || 2,
      people: t.people.map(function (p) { return { id: p.id, name: p.name, color: p.color }; }),
      tasks: t.tasks.map(function (k) { return { id: k.id, name: k.name, color: k.color, icon: k.icon }; })
    };
  }
  function roueLocale(rid) {
    var tours = A().getState().tours;
    for (var i = 0; i < tours.length; i++) if (tours[i].sync && tours[i].sync.roue === rid) return tours[i];
    return null;
  }
  function nouvelleRoueDepuis(rid, nom, cfg, proprio) {
    return {
      id: A().uid(), name: nom || 'Roue partagée', theme: cfg.theme || 0, icon: cfg.icon || 'Roue',
      cases: cfg.cases || 30, mode: cfg.mode || 'ordre',
      people: (cfg.people || []).map(function (p) { return { id: p.id, name: p.name, color: p.color }; }),
      tasks: (cfg.tasks || []).map(function (k) { return { id: k.id, name: k.name, color: k.color, icon: k.icon }; }),
      opened: {}, plan: null, history: [], palV: cfg.palV || 2,
      sync: { roue: rid, proprietaire: !!proprio }
    };
  }
  /* Remplace la configuration d'une roue synchronisée : les tours validés et l'historique restent
     (chaque résultat embarque son propre instantané de noms et couleurs). Les tirages non validés
     repartent sur la nouvelle configuration. */
  function majRoueLocale(t, nom, cfg) {
    t.name = nom; t.theme = cfg.theme; t.icon = cfg.icon; t.cases = cfg.cases; t.mode = cfg.mode; t.palV = cfg.palV || 2;
    t.people = (cfg.people || []).map(function (p) { return { id: p.id, name: p.name, color: p.color }; });
    t.tasks = (cfg.tasks || []).map(function (k) { return { id: k.id, name: k.name, color: k.color, icon: k.icon }; });
    Object.keys(t.opened).forEach(function (n) { if (!t.opened[n].validated) delete t.opened[n]; });
    var ids = t.people.map(function (p) { return p.id; });
    if (!t.plan || !t.plan.order || t.plan.order.length !== ids.length || !t.plan.order.every(function (x) { return ids.indexOf(x) >= 0; })) t.plan = null;
  }

  /* ---- Adoption d'un tour officiel (reçu du groupe ou gagné par un autre membre) ---- */
  function adopterTour(t, doc, silencieux) {
    var opts = doc.options || {}, res = opts.res;
    if (!res) return false;
    var n = +doc.numero;
    Object.keys(t.opened).forEach(function (k) { if (+k >= n && !t.opened[k].validated) delete t.opened[k]; });
    res.validated = true; res.syncSource = true;
    if (doc.auteur) res.auteur = doc.auteur;
    /* Marqueur d'attente durable, fonde sur les metadonnees reelles du snapshot :
       present tant que l'ecriture n'est pas confirmee par le serveur. */
    if (doc.enAttente) res.syncAttente = true; else delete res.syncAttente;
    t.opened[n] = res;
    t.history = t.history.filter(function (x) { return x.n !== n; });
    t.history.push(res);
    if (opts.plan) t.plan = opts.plan;
    return true;
  }
  /* Le marqueur vit dans opened[n] ET dans l'entree d'historique : apres un rechargement
     depuis le stockage local (JSON), ce ne sont plus les memes objets — poser ou lever le
     marqueur des deux cotes, sinon l'interface et l'etat divergent (case n°3 de nuit). */
  function poseAttente(t, n, att) {
    var local = t.opened[n];
    if (local) { if (att) local.syncAttente = true; else delete local.syncAttente; }
    for (var i = 0; i < t.history.length; i++) {
      var h = t.history[i];
      if (h.n === n && h !== local) { if (att) h.syncAttente = true; else delete h.syncAttente; }
    }
  }
  function nomMembre(uid) {
    var c = st.membresCache || [];
    for (var i = 0; i < c.length; i++) if (c[i].uid === uid) return c[i].nom;
    return 'un membre';
  }

  /* ---- Événements en direct ---- */
  window.__syncEvt = function (evt) {
    if (!evt || !evt.type) return;
    if (evt.type === 'partages') onPartages(evt);
    else if (evt.type === 'roue') onRoue(evt);
    else if (evt.type === 'tours') onTours(evt);
    else if (evt.type === 'tourRefuse') onTourRefuse(evt);
  };

  function onPartages(evt) {
    if (!st.actif) return;
    var vus = {};
    (evt.roues || []).forEach(function (rid) {
      vus[rid] = true;
      appel('ecouterRoue', { groupe: st.groupe.id, roue: rid });
      appel('ecouterTours', { groupe: st.groupe.id, roue: rid });
    });
    /* Une roue qui n'est plus annoncée : le partage a été retiré. La copie locale reste, hors synchro. */
    A().getState().tours.forEach(function (t) {
      if (t.sync && !t.sync.proprietaire && !t.sync.retire && !vus[t.sync.roue]) {
        t.sync.retire = true;
        appel('arreterEcoute', { cle: 'roue:' + t.sync.roue });
        appel('arreterEcoute', { cle: 'tours:' + t.sync.roue });
        A().save(); A().render();
        A().toast('Le partage de « ' + t.name + ' » a été retiré : la roue continue en local.');
      }
    });
  }

  function onRoue(evt) {
    if (!st.actif) return;
    var t = roueLocale(evt.roue);
    if (!evt.existe) {
      if (t && !t.sync.retire) {
        t.sync.retire = true; A().save(); A().render();
        A().toast('« ' + t.name + ' » a été retirée du groupe : la roue continue en local.');
      }
      return;
    }
    var proprio = evt.proprietaire === (st.moi && st.moi.uid);
    if (!t) {
      t = nouvelleRoueDepuis(evt.roue, evt.nom, evt.config || {}, proprio);
      A().getState().tours.push(t);
      A().save(); A().render();
      A().toast('Nouvelle roue partagée : « ' + t.name + ' »');
    } else {
      if (proprio) return; /* mes propres roues : mon téléphone est la source */
      majRoueLocale(t, evt.nom, evt.config || {});
      t.sync.proprietaire = false;
      A().save(); A().render();
    }
  }

  /* Comparaison insensible a l'ordre des cles : le transit Firestore/Java ne le conserve pas,
     et un faux ecart declenchait un toast « resultat officiel adopte » chez le gagnant. */
  function canonJson(x) {
    return JSON.stringify(x, function (k, v) {
      return v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce(function (o, kk) { o[kk] = v[kk]; return o; }, {}) : v;
    });
  }

  function onTours(evt) {
    if (!st.actif) return;
    var t = roueLocale(evt.roue);
    if (!t) return;
    var presents = {}, change = false;
    (evt.tours || []).forEach(function (doc) {
      var n = +doc.numero; presents[n] = true;
      var local = t.opened[n];
      if (!local || !local.validated) {
        var mien = !!(doc.auteur && st.moi && doc.auteur === st.moi.uid);
        if (adopterTour(t, doc, true)) {
          change = true;
          if (mien) { /* simple echo de ma propre ecriture en attente : appliquerValidation terminera */ }
          else {
            A().toast('Case ' + (n + 1) + ' de « ' + t.name + ' » validée par ' + nomMembre(doc.auteur));
            /* Je validais cette meme case : le conflit est perdu, le resultat officiel est la —
               terminer le flux sans attendre la promesse native (parfois longue a revenir). */
            if (t.sync && t.sync.valEnCours === n) { delete t.sync.valEnCours; A().save(); A().go('cal', t.id); }
          }
        }
      } else {
        var distant = doc.options && doc.options.res;
        if (distant && canonJson(distant.assign) !== canonJson(local.assign)) {
          adopterTour(t, doc, true); change = true;
          A().toast('Case ' + (n + 1) + ' de « ' + t.name + ' » : résultat officiel adopté (' + nomMembre(doc.auteur) + ')');
        } else if (doc.enAttente) { if (!local.syncAttente) { poseAttente(t, n, true); change = true; } }
        else if (local.syncAttente) { poseAttente(t, n, false); change = true; }
      }
    });
    /* Un tour validé ici mais absent du groupe (correction du propriétaire) : on le retire, sauf s'il est encore en attente d'envoi. */
    Object.keys(t.opened).forEach(function (k) {
      var r = t.opened[k];
      if (r.validated && r.syncSource && !r.syncAttente && !presents[k]) {
        delete t.opened[k];
        t.history = t.history.filter(function (x) { return x.n !== +k; });
        change = true;
      }
    });
    if (change) { A().save(); A().render(); }
  }

  function onTourRefuse(evt) {
    var t = roueLocale(evt.roue);
    if (!t) return;
    var n = +evt.numero, local = t.opened[n];
    if (local && local.syncAttente) {
      /* Notre écriture hors ligne a été refusée : un autre résultat est officiel, l'écoute l'apportera. */
      delete local.syncAttente; delete t.opened[n];
      t.history = t.history.filter(function (x) { return x.n !== n; });
      A().save();
      appel('lireTour', { groupe: st.groupe.id, roue: evt.roue, numero: evt.numero }).then(function (r) {
        if (r.ok && adopterTour(t, { numero: evt.numero, auteur: r.auteur, options: r.options }, true)) {
          A().save(); A().render();
          A().toast('Case ' + (n + 1) + ' de « ' + t.name + ' » : le résultat de ' + nomMembre(r.auteur) + ' était déjà accepté, il est adopté.');
        }
      });
    }
  }

  /* ---- Démarrage : réactivation silencieuse si la synchro était active ---- */
  var demarre = false;
  function init() {
    if (!PONT || !st.actif || !st.config || !st.groupe || demarre) return;
    demarre = true;
    var r = activerPont();
    if (!r.ok) { st.erreur = 'activation'; saveSt(); return; }
    appel('connecter', { groupe: st.groupe.id }).then(function (c) {
      if (!c.ok) { st.erreur = c.raison; saveSt(); return; }
      if (st.moi && c.uid !== st.moi.uid) {
        /* Téléphone réinstallé ou données effacées : l'identité anonyme a changé. */
        st.erreur = 'identite'; saveSt(); A().render();
        return;
      }
      delete st.erreur; saveSt();
      appel('ecouterPartages', { groupe: st.groupe.id });
      A().getState().tours.forEach(function (t) {
        if (t.sync && !t.sync.retire) {
          appel('ecouterRoue', { groupe: st.groupe.id, roue: t.sync.roue });
          appel('ecouterTours', { groupe: st.groupe.id, roue: t.sync.roue });
        }
      });
      rafraichirMembres();
    });
  }

  function rafraichirMembres() {
    if (!st.actif || !st.groupe) return Promise.resolve([]);
    return appel('membres', { groupe: st.groupe.id }).then(function (r) {
      if (r.ok) { st.membresCache = r.membres; saveSt(); }
      return r.ok ? r.membres : [];
    });
  }

  /* ---- Validation d'un tour sur une roue synchronisée ---- */
  function valider(t, rr) {
    if (!st.actif || !st.groupe || !t.sync) { A().toast('Synchro inactive'); return; }
    var donnees = { res: rr, plan: t.plan };
    A().toast('Validation et synchronisation…');
    t.sync.valEnCours = rr.n;
    appel('validerTour', { groupe: st.groupe.id, roue: t.sync.roue, numero: String(rr.n), options: donnees }).then(function (r) {
      delete t.sync.valEnCours;
      /* Entre-temps, l'ecoute a pu adopter le resultat officiel d'un autre membre (conflit
         perdu) : le flux est deja termine pour l'utilisateur — ne rien rejouer par-dessus
         (ni ecriture hors ligne, ni boite « valider en local », ni second toast). */
      var o = t.opened[rr.n];
      if (o && o.validated && o.auteur && o.auteur !== (st.moi && st.moi.uid)) { A().save(); A().render(); return; }
      if (r.ok) {
        appliquerValidation(t, rr);
        A().toast('Tour validé et synchronisé');
      } else if (r.raison === 'existe') {
        appel('lireTour', { groupe: st.groupe.id, roue: t.sync.roue, numero: String(rr.n) }).then(function (d) {
          if (d.ok && adopterTour(t, { numero: String(rr.n), auteur: d.auteur, options: d.options }, true)) {
            A().save(); A().go('cal', t.id);
            A().toast('Case déjà validée par ' + nomMembre(d.auteur) + ' : son résultat est adopté');
          } else { A().toast('Case déjà validée par un autre membre, relecture impossible'); A().render(); }
        });
      } else if (r.raison === 'reseau' || r.raison === 'delai') {
        /* Hors ligne : la bibliothèque met l'écriture en file ; si un autre membre gagne entre-temps,
           les règles refusent notre écriture et l'écoute apporte le résultat officiel. */
        appel('validerTourHorsLigne', { groupe: st.groupe.id, roue: t.sync.roue, numero: String(rr.n), options: donnees });
        rr.syncAttente = true;
        appliquerValidation(t, rr);
        A().toast('Tour validé : synchronisé au retour du réseau');
      } else if (r.raison === 'refuse') {
        t.sync.retire = true; A().save(); A().render();
        A().toast('Ton accès à cette roue a été retiré : elle continue en local.');
      } else if (r.raison === 'quota') {
        A().toast('Quota gratuit du groupe atteint : la synchro reprend plus tard. Réessaie de valider.');
      } else {
        A().confirmBox('La synchronisation a échoué (' + (r.raison || 'erreur') + '). Valider quand même ce tour sur ce téléphone seulement ?', 'Valider en local', function () {
          appliquerValidation(t, rr);
          A().toast('Tour validé localement seulement');
        });
      }
    });
  }
  function appliquerValidation(t, rr) {
    rr.validated = true; rr.syncSource = true;
    /* Signature par l'auteur : l'historique local porte qui a validé, comme le document du groupe. */
    rr.auteur = (window.AkSync && AkSync.uid ? AkSync.uid() : '') || (st.moi && st.moi.uid) || '';
    /* Déduplication par numéro : l'écoute live peut avoir déjà adopté notre propre écriture
       (instantané local de la transaction avant sa confirmation) — sans filtre, le tour
       gagnant apparaissait deux fois dans l'historique. */
    t.history = t.history.filter(function (x) { return x.n !== rr.n; });
    t.history.push(rr);
    A().save(); A().go('cal', t.id);
  }

  /* ---- Poussée d'une mise à jour de configuration (propriétaire) ---- */
  function majRoue(t) {
    if (!st.actif || !st.groupe || !t.sync || !t.sync.proprietaire || t.sync.retire) return;
    appel('majRoue', { groupe: st.groupe.id, roue: t.sync.roue, nom: t.name, config: configPour(t) }).then(function (r) {
      if (!r.ok && r.raison !== 'reseau') A().toast('Mise à jour synchronisée non envoyée (' + (r.raison || 'erreur') + ')');
    });
  }

  /* ---- Partage d'une roue ---- */
  function partagerRoue(t, uids, apres) {
    var rid = t.sync && t.sync.roue;
    if (!rid) { var cr = codeSur(10); if (!cr) return; rid = 'r' + cr; }
    appel('partagerRoue', { groupe: st.groupe.id, roue: rid, nom: t.name, config: configPour(t), uids: uids }).then(function (r) {
      if (!r.ok) { A().toast('Partage impossible (' + (r.raison || 'erreur') + ')'); return; }
      t.sync = { roue: rid, proprietaire: true };
      /* Les tours déjà validés partent dans le groupe. */
      t.history.forEach(function (h) {
        if (h.validated) {
          h.syncSource = true;
          appel('validerTourHorsLigne', { groupe: st.groupe.id, roue: rid, numero: String(h.n), options: { res: h, plan: null } });
        }
      });
      A().save();
      appel('ecouterRoue', { groupe: st.groupe.id, roue: rid });
      appel('ecouterTours', { groupe: st.groupe.id, roue: rid });
      if (apres) apres();
      A().toast('Roue partagée avec le groupe');
    });
  }

  /* ---- Règles de sécurité affichées à l'administrateur (texte canonique, code remplacé) ---- */
  /*REGLES-DEBUT*/
  var REGLES_MODELE = 'rules_version = \'2\';\n// Règles Akiletour? — synchro par groupe. Le code d\'installation ci-dessous est secret :\n// l\'appli en tire un aléatoire et l\'écrit dans le texte que l\'administrateur colle dans la console.\n// Les clients ne peuvent pas lire les règles ni le code.\n// Le marqueur __CODE_INSTALLATION__ est remplacé par l\'appli au moment de la création du groupe.\nservice cloud.firestore {\n  match /databases/{db}/documents {\n    function signed() { return request.auth != null; }\n    function membre(g) {\n      return signed() && exists(/databases/$(db)/documents/groupes/$(g)/membres/$(request.auth.uid));\n    }\n    function orga(g) {\n      return signed() && get(/databases/$(db)/documents/groupes/$(g)/membres/$(request.auth.uid)).data.role == \'organisateur\';\n    }\n    // Propriétaire d\'une roue = celui qui l\'a créée (l\'organisateur n\'a aucun accès implicite).\n    function proprio(g, r) {\n      return signed() && get(/databases/$(db)/documents/groupes/$(g)/roues/$(r)).data.proprietaire == request.auth.uid;\n    }\n    function acces(g, r) {\n      return membre(g) &&\n        exists(/databases/$(db)/documents/groupes/$(g)/roues/$(r)/acces/$(request.auth.uid));\n    }\n    function invitationConsommee(g, code) {\n      let ref = /databases/$(db)/documents/groupes/$(g)/invitations/$(code);\n      return get(ref).data.utilise == false\n        && get(ref).data.expire > request.time\n        && getAfter(ref).data.utilise == true\n        && getAfter(ref).data.utilisePar == request.auth.uid;\n    }\n\n    // Fiche de test personnelle : le test de santé de la configuration écrit et relit ici.\n    match /sante/{uid} {\n      allow get, list, write: if signed() && request.auth.uid == uid;\n    }\n\n    // Installation : un seul document, créé une fois avec le code d\'installation, dans la même\n    // écriture que le groupe. Illisible par les clients. Après, plus aucun groupe ne peut être créé.\n    match /installation/{x} {\n      allow read, update, delete: if false;\n      allow create: if signed() && x == \'amorce\'\n        && request.resource.data.keys().hasOnly([\'code\'])\n        && request.resource.data.code == \'__CODE_INSTALLATION__\';\n    }\n\n    match /groupes/{g} {\n      allow create: if signed()\n        && !exists(/databases/$(db)/documents/installation/amorce)\n        && existsAfter(/databases/$(db)/documents/installation/amorce)\n        && request.resource.data.organisateur == request.auth.uid\n        && request.resource.data.keys().hasOnly([\'nom\', \'organisateur\']);\n      allow read: if membre(g);\n      allow update, delete: if false;\n\n      match /membres/{uid} {\n        allow list: if membre(g);\n        allow get: if membre(g) || (signed() && request.auth.uid == uid);\n        allow create: if signed() && request.auth.uid == uid\n          && request.resource.data.keys().hasOnly([\'nom\', \'role\', \'code\'])\n          && (\n            (request.resource.data.role == \'organisateur\'\n              && getAfter(/databases/$(db)/documents/groupes/$(g)).data.organisateur == uid\n              && !exists(/databases/$(db)/documents/groupes/$(g)))\n            ||\n            (request.resource.data.role == \'membre\'\n              && invitationConsommee(g, request.resource.data.code))\n          );\n        allow delete: if orga(g) && uid != request.auth.uid;\n        allow update: if false;\n\n        // Annonces de partage : le propriétaire d\'une roue signale la roue au membre,\n        // qui découvre ainsi les roues auxquelles il a accès (les roues ne se listent pas).\n        match /partages/{r} {\n          allow get, list: if membre(g) && request.auth.uid == uid;\n          allow create, delete: if membre(g)\n            && exists(/databases/$(db)/documents/groupes/$(g)/membres/$(uid))\n            && get(/databases/$(db)/documents/groupes/$(g)/roues/$(r)).data.proprietaire == request.auth.uid;\n          allow update: if false;\n        }\n      }\n\n      match /invitations/{code} {\n        allow get: if signed();\n        allow list: if false;\n        // Tout membre peut inviter (choix produit réglable : orga(g) pour réserver à l\'organisateur).\n        allow create: if membre(g)\n          && request.resource.data.utilise == false\n          && request.resource.data.expire is timestamp\n          && request.resource.data.par == request.auth.uid\n          && request.resource.data.keys().hasOnly([\'utilise\', \'expire\', \'par\']);\n        allow update: if signed()\n          && resource.data.utilise == false\n          && request.resource.data.utilise == true\n          && request.resource.data.utilisePar == request.auth.uid\n          && request.resource.data.diff(resource.data).affectedKeys().hasOnly([\'utilise\', \'utilisePar\'])\n          && existsAfter(/databases/$(db)/documents/groupes/$(g)/membres/$(request.auth.uid))\n          && getAfter(/databases/$(db)/documents/groupes/$(g)/membres/$(request.auth.uid)).data.code == code;\n        allow delete: if orga(g) || (membre(g) && resource.data.par == request.auth.uid);\n      }\n\n      match /roues/{r} {\n        allow read: if acces(g, r) || (membre(g) && resource.data.proprietaire == request.auth.uid);\n        // Un membre crée une roue dont il est propriétaire, avec son propre accès dans la même écriture.\n        allow create: if membre(g)\n          && request.resource.data.proprietaire == request.auth.uid\n          && request.resource.data.keys().hasOnly([\'nom\', \'proprietaire\', \'config\'])\n          && existsAfter(/databases/$(db)/documents/groupes/$(g)/roues/$(r)/acces/$(request.auth.uid));\n        allow update, delete: if membre(g) && proprio(g, r);\n\n        match /acces/{uid} {\n          allow read: if membre(g) && (proprio(g, r) || request.auth.uid == uid);\n          // Le propriétaire de la roue donne l\'accès à un membre du groupe.\n          allow create: if membre(g)\n            && getAfter(/databases/$(db)/documents/groupes/$(g)/roues/$(r)).data.proprietaire == request.auth.uid\n            && exists(/databases/$(db)/documents/groupes/$(g)/membres/$(uid));\n          allow delete: if membre(g) && (proprio(g, r) || request.auth.uid == uid);\n          allow update: if false;\n        }\n\n        match /tours/{n} {\n          allow read: if acces(g, r);\n          allow create: if acces(g, r)\n            && n.matches(\'[0-9]+\')\n            && request.resource.data.keys().hasOnly([\'numero\', \'options\', \'auteur\'])\n            && request.resource.data.auteur == request.auth.uid;\n          allow update, delete: if membre(g) && proprio(g, r);\n        }\n      }\n    }\n  }\n}\n';
  /*REGLES-FIN*/
  function reglesTexte(code) { return REGLES_MODELE.split('__CODE_INSTALLATION__').join(code); }

  /* ---- Écran Synchronisation ---- */
  function render() {
    var h = '<div class="top"><button data-act="back" aria-label="Retour">‹</button><h1>Synchronisation</h1></div>';
    if (!PONT) {
      h += '<p class="note">Cette version de l\'application n\'inclut pas la synchronisation.</p>';
      A().setApp(h); return;
    }
    if (!st.actif || !st.groupe) {
      h += '<p class="note">La synchro est facultative. Sans elle, tout reste sur ce téléphone et l\'appli n\'utilise pas Internet.</p>' +
        '<p class="note">Avec elle, un groupe (une famille, des colocataires) partage des roues entre ses téléphones : chacun voit les tours validés des autres en direct. Pour cet essai, ouvre le « Guide de test pas à pas » ci-dessous : il te guide étape par étape, avec captures d\'écran, que le projet Firebase soit déjà prêt ou à créer. L\'appli n\'embarque aucune clé par défaut.</p>';
      if (st.erreur === 'identite') h += '<p class="note" style="color:#b71c1c">Ce téléphone n\'est plus reconnu comme membre du groupe (application réinstallée ou données effacées). Demande une nouvelle invitation.</p>';
      h += '<button class="fab" data-act="sycreer">Créer un groupe (organisateur)</button>' +
        '<button class="fab sec" data-act="syrejoindre">Rejoindre un groupe</button>' +
        '<button class="fab sec" data-act="syguide">Guide de test pas à pas</button>';
      A().setApp(h); return;
    }
    h += '<div class="card2"><b>' + esc(st.groupe.nom) + '</b><p class="note" style="margin:6px 0 0">Membre : ' + esc(st.moi.nom) + (st.moi.role === 'organisateur' ? ' (organisateur)' : '') + (st.erreur ? ' · <span style="color:#b71c1c">connexion en échec (' + esc(st.erreur) + '), nouvel essai au prochain lancement</span>' : '') + '</p></div>';
    var mc = st.membresCache || [];
    h += '<div class="sec-t">Membres (' + mc.length + ')</div><ul class="list">' + mc.map(function (m) {
      return '<li><span class="who"><b>' + esc(m.nom) + '</b><small>' + (m.role === 'organisateur' ? 'organisateur' : 'membre') + (m.uid === st.moi.uid ? ' (moi)' : '') + '</small></span>' +
        (st.moi.role === 'organisateur' && m.uid !== st.moi.uid ? '<button class="abs" data-act="syexclure" data-u="' + esc(m.uid) + '" data-n="' + esc(m.nom) + '">Retirer</button>' : '') + '</li>';
    }).join('') + '</ul>';
    h += '<button class="fab" data-act="syinviter">Inviter un proche</button>' +
      '<button class="fab sec" data-act="symembres">Actualiser la liste</button>' +
      '<p class="note">Les roues se partagent depuis l\'écran Réglages de chaque roue (section « Partage avec le groupe »).</p>' +
      '<button class="fab sec" data-act="syguide">Guide de test pas à pas</button>' +
      '<button class="fab sec" data-act="syquitter">Quitter le groupe</button>' +
      '<button class="fab warn" data-act="systop">Désactiver la synchro sur ce téléphone</button>';
    A().setApp(h);
  }

  /* ---- Dialogues des parcours ---- */
  /* ---- Assistant pas à pas (captures d'écran de la console) ---- */
  /* Liens vers la console et boutons « Copier » (délégation de clic, un seul écouteur). */
  var LIENS_OK = /^https:\/\/console\.(firebase|cloud)\.google\.com\//;
  function lien(url, texte) { return '<a href="' + esc(url) + '" data-ext="' + esc(url) + '" style="font-weight:700;color:#1565c0;text-decoration:underline">' + esc(texte) + ' ↗</a>'; }
  function cp(val, label) { return '<button type="button" data-cp="' + esc(val) + '" style="margin:2px 0 2px 6px;padding:4px 10px;border-radius:8px;border:1.5px solid #00838f;background:#fff;color:#006064;font:inherit;font-size:.9em;font-weight:700;min-width:84px;min-height:36px">' + esc(label || 'Copier') + '</button>'; }
  function valCp(val) { return '<div style="margin:4px 0 8px;padding:6px 8px;border:1px dashed rgba(0,0,0,.3);border-radius:8px;display:flex;align-items:center;justify-content:space-between;gap:8px"><code style="word-break:break-all">' + esc(val) + '</code>' + cp(val, 'Copier') + '</div>'; }
  function consoleUrl(chemin, id) { return 'https://console.firebase.google.com/' + (id ? 'project/' + id + '/' + chemin : ''); }
  function cloudKeys(id) { return 'https://console.cloud.google.com/apis/credentials' + (id ? '?project=' + id : ''); }
  if (typeof document !== 'undefined') document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-ext],[data-cp]') : null;
    if (!t) return;
    e.preventDefault();
    if (t.hasAttribute('data-cp')) { A().copyText(t.getAttribute('data-cp')); return; }
    var u = t.getAttribute('data-ext');
    if (!LIENS_OK.test(u)) return;
    if (window.Android && Android.openUrl) Android.openUrl(u); else window.open(u, '_blank', 'noopener');
  });
  var wiz = {};
  function imgG(nom, alt) {
    return '<img src="guide/' + nom + '" alt="' + esc(alt) + '" style="display:block;width:100%;height:auto;margin:8px 0;border:1px solid rgba(0,0,0,.15);border-radius:8px">';
  }
  /* Étapes console, communes au guide et à la création (cas « projet à créer »). */
  function etapesConsole() {
    return [
      { t: 'Le projet Firebase', h: '<p style="margin:0 0 8px">Ouvre la console : ' + lien(consoleUrl(), 'console.firebase.google.com') + ' (ton compte Google), puis <b>Créer un projet</b> et donne-lui ce nom :</p>' + valCp('Akiletour') + '<p style="margin:0 0 8px"> Aucun compte de facturation : le plan Spark est gratuit.</p><p style="margin:0">Sur téléphone, si une fenêtre « Cloud Shell » s\'ouvre : <b>Annuler</b>.</p>' + imgG('etape1-nom-projet.jpg', 'Créer un projet : le nom') },
      { t: 'Assistance IA', h: '<p style="margin:0">Laisse Gemini <b>désactivé</b> (non nécessaire), puis <b>Continuer</b>.</p>' + imgG('etape2-gemini-off.jpg', 'Gemini désactivé') },
      { t: 'Google Analytics', h: '<p style="margin:0">Désactive <b>Google Analytics</b> (non nécessaire), puis <b>Créer un projet</b>.</p>' + imgG('etape3-analytics-off.jpg', 'Analytics désactivé') },
      { t: 'L\'appli Android', h: '<p style="margin:0 0 8px"><b>Paramètres du projet → Paramètres généraux</b> (roue crantée), section <b>Vos applications</b> : <b>Ajoutez une application</b>, icône <b>Android</b>.</p><p style="margin:0">Nom du package à saisir :</p>' + valCp('app.akiletour.test') + '<p style="margin:0 0 8px">Pseudo de l\'application :</p>' + valCp('Akiletour test') + '<p style="margin:0">Le champ SHA-1 reste <b>vide</b>, puis « Enregistrer l\'application ».</p>' + imgG('parametres-applications.jpg', 'Bouton Ajoutez une application') + imgG('ajouter-app-android.jpg', 'Formulaire de l\'appli Android') },
      { t: 'La connexion anonyme', h: '<p style="margin:0"><b>Authentication</b> (' + lien(consoleUrl(), 'ouvrir la console') + ') : <b>Commencer</b>, choisis <b>Anonyme</b>, active l\'interrupteur, <b>Enregistrer</b>.</p>' + imgG('auth-anonyme.jpg', 'Activer la connexion anonyme') },
      { t: 'La base Firestore', h: '<p style="margin:0">Menu <b>Bases de données</b> : choisis <b>Firestore</b> (pas Realtime Database), <b>Créer une base de données</b> : « Standard », <b>mode production</b>, région :</p>' + valCp('eur3') + '<p style="margin:0">(eur3 = Europe)</p>' + imgG('menu-bases-de-donnees.jpg', 'Choisir Firestore dans le menu') },
      { t: 'Où trouver les 3 valeurs', h: '<p style="margin:0 0 8px">Tu vas recopier <b>3 valeurs</b> à l\'étape suivante. Ouvre ' + lien(consoleUrl(), 'la console Firebase') + ' et ' + lien(cloudKeys(), 'la page des clés Google Cloud') + ' (même compte Google). Les voici une par une :</p><ol style="margin:0 0 8px;padding-left:20px"><li><b>ID du projet</b> : console Firebase → roue crantée → <b>Paramètres du projet</b> → <b>Paramètres généraux</b>, ligne « ID du projet » (minuscules et tirets, ex. akiletour-1a2b3).</li><li><b>ID de l\'application</b> : même page, tout en bas dans <b>Vos applications</b> (appli Android) : ligne « ID de l\'application », de la forme <b>1:123456789:android:abc123…</b></li></ol>' + imgG('parametres-generaux.jpg', 'Paramètres généraux du projet') + '<ol start="3" style="margin:0 0 8px;padding-left:20px"><li><b>Clé API</b> : sur <b>console.cloud.google.com</b> (même compte Google, même projet) → « API et services » → <b>Identifiants</b> → ligne « Android key » → <b>Afficher la clé</b>. Elle commence par <b>AIza</b>.</li></ol>' + imgG('cloud-cles-api.jpg', 'La clé API dans les identifiants') + '<p style="margin:0">Astuce : appui long sur une valeur pour la copier, puis colle-la dans le champ correspondant.</p>' }
    ];
  }
  function choixProjet(titre, suite) {
    A().dialog(titre, '<div class="note" style="margin:0;line-height:1.45">' +
      '<p style="margin:0 0 8px">La synchro passe par un projet Firebase (plan gratuit Spark, rien à payer).</p>' +
      '<p style="margin:0">Un projet « prêt » a déjà : l\'appli Android enregistrée, la connexion anonyme activée et la base Firestore créée. Sinon, l\'assistant te guide pour tout créer, captures à l\'appui.</p></div>',
      [{ label: 'Annuler', cls: 'sec' },
        { label: 'Je crée le projet', keep: true, fn: function () { suite('nouveau'); } },
        { label: 'Projet déjà prêt', keep: true, fn: function () { suite('pret'); } }]);
  }
  function dlgCreer() {
    wiz = { choix: null, vals: { p: '', a: '', k: '' }, cfgTxt: '', cfg: null, nomg: '', nomm: '' };
    choixProjet('Créer un groupe', function (c) { wiz.choix = c; wizCreer(0); });
  }
  function wizCons() { var c = etapesConsole(); return wiz.choix === 'nouveau' ? c : [c[c.length - 1]]; }
  function wizCreerTotal() { return wizCons().length + 2; }
  function wizRetourChoix() { choixProjet('Créer un groupe', function (c) { wiz.choix = c; wizCreer(0); }); }
  function lireChamps() {
    var g = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
    wiz.vals = { p: g('sy-vp'), a: g('sy-va'), k: g('sy-vk') };
    var t = document.getElementById('sy-cfg'); wiz.cfgTxt = t ? t.value : wiz.cfgTxt;
  }
  /* Vérifie le format des 3 valeurs ; affiche ✓ / message sous chaque champ ; renvoie la config si tout est bon. */
  function validerValeurs(v, strict) {
    var regles = [
      ['sy-vp', v.p, /^[a-z][a-z0-9\-]{4,28}[a-z0-9]$/, 'L\'ID du projet : minuscules, chiffres et tirets (ex. akiletour-1a2b3).'],
      ['sy-va', v.a, /^\d+:\d+:android:[0-9a-f]+$/, 'Forme attendue : 1:123456789:android:abc123… (appli Android, pas Web).'],
      ['sy-vk', v.k, /^AIza[0-9A-Za-z_\-]{20,}$/, 'La clé API commence par AIza et ne contient aucun espace.']
    ], bon = true;
    regles.forEach(function (r) {
      var m = document.getElementById(r[0] + '-m'), okf = r[2].test(r[1]);
      if (!okf) bon = false;
      if (m) { m.style.color = !r[1] ? '' : (okf ? '#2e7d32' : '#b71c1c'); m.textContent = !r[1] ? '' : (okf ? '✓ Valeur reconnue' : r[3]); }
    });
    var lz = document.getElementById('sy-liens');
    if (lz) lz.innerHTML = regles[0][2].test(v.p) ? 'Liens directs pour ton projet : ' + lien(consoleUrl('settings/general', v.p), 'Paramètres généraux') + ' · ' + lien(cloudKeys(v.p), 'Clés API') : '';
    if (!bon) { if (strict) A().toast('Vérifie les 3 valeurs (ou colle le bloc complet)'); return null; }
    return emu({ apiKey: v.k, appId: v.a, projectId: v.p });
  }
  function wizCreer(i) {
    var cons = wizCons(), total = cons.length + 2;
    if (i < cons.length) {
      var e = cons[i];
      A().dialog('Étape ' + (i + 1) + '/' + total + ' — ' + e.t,
        '<div class="note" style="margin:0;line-height:1.45">' + e.h + '</div>',
        [{ label: 'Annuler', cls: 'sec' },
          { label: 'Précédent', cls: 'sec', keep: true, fn: i > 0 ? function () { wizCreer(i - 1); } : wizRetourChoix },
          { label: 'Suivant', keep: true, fn: function () { wizCreer(i + 1); } }]);
      return;
    }
    if (i === cons.length) {
      var v = wiz.vals || (wiz.vals = { p: '', a: '', k: '' });
      var fld = function (id, lib, ph, val) { return '<div class="sec-t">' + lib + '</div><input type="text" id="' + id + '" value="' + esc(val) + '" placeholder="' + ph + '" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="' + lib + '"><div id="' + id + '-m" class="note" style="margin:2px 0 0;min-height:16px"></div>'; };
      A().dialog('Étape ' + (i + 1) + '/' + total + ' — Tes 3 valeurs',
        '<div class="note" style="margin:0 0 4px;line-height:1.45"><p style="margin:0">Renseigne les 3 valeurs vues à l\'étape précédente. Chaque champ est vérifié pendant la saisie.</p></div>' +
        fld('sy-vp', 'ID du projet', 'ex. akiletour-1a2b3', v.p) + fld('sy-va', 'ID de l\'application', '1:123456789:android:abc123…', v.a) + fld('sy-vk', 'Clé API', 'AIza…', v.k) + '<div id="sy-liens" class="note" style="margin:6px 0 0;line-height:1.8"></div>' +
        '<div class="sec-t">Ou importe le fichier google-services.json</div><div class="note" style="margin:0 0 4px">Sélectionne le fichier téléchargé depuis la console : les 3 valeurs sont lues automatiquement.</div><label style="display:inline-block;margin:2px 0 6px;padding:8px 14px;border-radius:8px;border:1.5px solid #00838f;color:#006064;font-weight:700;background:#fff">Choisir le fichier…<input type="file" id="sy-file" accept=".json,application/json,text/plain,*/*" style="position:absolute;opacity:0;width:1px;height:1px"></label><div id="sy-file-m" class="note" style="margin:0 0 4px;min-height:16px"></div>' +
        '<div class="sec-t">Ou colle tout d\'un coup</div><div class="note" style="margin:0 0 4px">Les 3 valeurs (une par ligne) ou le contenu de google-services.json (son téléchargement échoue souvent sur téléphone : les 3 valeurs suffisent).</div>' +
        '<textarea id="sy-cfg" rows="3" aria-label="Configuration du projet">' + esc(wiz.cfgTxt) + '</textarea>',
        [{ label: 'Annuler', cls: 'sec' },
          { label: 'Précédent', cls: 'sec', keep: true, fn: function () { lireChamps(); if (i > 0) wizCreer(i - 1); else wizRetourChoix(); } },
          { label: 'Vérifier et continuer', keep: true, fn: function () {
            lireChamps();
            var cfg = wiz.cfgTxt.trim() ? lireConfig(wiz.cfgTxt) : validerValeurs(wiz.vals, true);
            if (!cfg) { if (wiz.cfgTxt.trim()) A().toast('Configuration non reconnue : colle les trois valeurs ou le bloc google-services.json'); return; }
            wiz.cfg = cfg; wizCreer(i + 1);
          } }]);
      ['sy-vp', 'sy-va', 'sy-vk'].forEach(function (id) { var el = document.getElementById(id); if (el) { el.addEventListener('input', function () { lireChamps(); validerValeurs(wiz.vals, false); }); } });
      var fi = document.getElementById('sy-file');
      if (fi) fi.addEventListener('change', function () {
        var f = fi.files && fi.files[0], m = document.getElementById('sy-file-m');
        if (!f) return;
        if (f.size > 262144) { m.style.color = '#b71c1c'; m.textContent = 'Fichier trop gros pour être un google-services.json.'; return; }
        var rd = new FileReader();
        rd.onload = function () {
          var cfg = lireConfig(String(rd.result || ''));
          if (!cfg) { m.style.color = '#b71c1c'; m.textContent = 'Ce fichier ne contient pas de configuration Firebase reconnue (attendu : google-services.json de l\'appli Android).'; return; }
          wiz.vals = { p: cfg.projectId, a: cfg.appId, k: cfg.apiKey }; wiz.cfgTxt = '';
          ['sy-vp:p', 'sy-va:a', 'sy-vk:k'].forEach(function (x) { var q = x.split(':'); document.getElementById(q[0]).value = wiz.vals[q[1]]; });
          document.getElementById('sy-cfg').value = '';
          validerValeurs(wiz.vals, false);
          m.style.color = '#2e7d32'; m.textContent = '✓ ' + f.name + ' importé : les 3 valeurs ci-dessus sont remplies.';
        };
        rd.onerror = function () { m.style.color = '#b71c1c'; m.textContent = 'Lecture du fichier impossible.'; };
        rd.readAsText(f);
      });
      validerValeurs(wiz.vals, false);
      return;
    }
    A().dialog('Étape ' + total + '/' + total + ' — Ton groupe et toi',
      '<div class="sec-t">Nom du groupe</div><input type="text" id="sy-nomg" value="' + esc(wiz.nomg) + '" aria-label="Nom du groupe" placeholder="Famille, Coloc…">' +
      '<div class="sec-t">Ton prénom dans le groupe</div><input type="text" id="sy-nomm" value="' + esc(wiz.nomm) + '" aria-label="Ton prénom">',
      [{ label: 'Annuler', cls: 'sec' },
        { label: 'Précédent', cls: 'sec', keep: true, fn: function () { wiz.nomg = document.getElementById('sy-nomg').value; wiz.nomm = document.getElementById('sy-nomm').value; wizCreer(i - 1); } },
        { label: 'Suivant', keep: true, fn: function () {
          wiz.nomg = document.getElementById('sy-nomg').value.trim(); wiz.nomm = document.getElementById('sy-nomm').value.trim();
          if (!wiz.nomg || !wiz.nomm) { A().toast('Donne un nom au groupe et ton prénom'); return; }
          dlgRegles(wiz.cfg, wiz.nomg, wiz.nomm);
        } }]);
  }
  function dlgRegles(cfg, nomg, nomm) {
    var code = codeSur(20); if (!code) return;
    A().dialog('Dernière étape console : les règles', '<div class="note" style="margin:0;line-height:1.45">' +
      '<p style="margin:0 0 8px">Dans Firestore, onglet <b>Règles</b> : remplace tout par le texte ci-dessous (il contient le code d\'installation généré pour ton groupe), puis <b>Publier</b>. Tu n\'as rien à inventer ni à recopier à la main.</p><p style="margin:0 0 8px">' + lien(consoleUrl('firestore/rules', cfg.projectId), 'Ouvrir l\'onglet Règles de ton projet') + '</p></div>' +
      '<textarea id="sy-rules" rows="8" readonly aria-label="Règles de sécurité à publier">' + esc(reglesTexte(code)) + '</textarea>',
      [{ label: 'Retour', cls: 'sec', keep: true, fn: function () { wizCreer(wizCreerTotal() - 1); } },
        { label: 'Copier les règles', keep: true, fn: function () { A().copyText(reglesTexte(code)); } },
        { label: 'Règles publiées : tester et créer', cls: 'fab', keep: true, fn: function () { testerEtCreer(cfg, nomg, nomm, code); } }]);
  }
  function testerEtCreer(cfg, nomg, nomm, code) {
    st.config = cfg; saveSt();
    var r = activerPont();
    if (!r.ok) { A().toast('Configuration refusée (' + (r.raison || '?') + ')'); return; }
    A().toast('Test de la configuration…');
    appel('sante', { groupe: 'test' }).then(function (s) {
      var lignes = s.etapes ? s.etapes.map(function (e) { return (e.ok ? '✓ ' : '✗ ') + esc(e.nom) + (e.detail && !e.ok ? ' (' + esc(e.detail) + ')' : ''); }).join('<br>') : '';
      if (!s.ok) {
        A().dialog('Test de configuration en échec', '<p class="note" style="margin:0 0 8px">Vérifie que la connexion anonyme est activée, que la base existe et que les règles sont publiées.</p><p class="note" style="margin:0">' + lignes + '</p>',
          [{ label: 'Retour', cls: 'sec', keep: true, fn: function () { dlgRegles(cfg, nomg, nomm); } }]);
        return;
      }
      var cg = codeSur(10); if (!cg) return;
      var gid = 'g' + cg;
      appel('creerGroupe', { gid: gid, nom: nomg, membre: nomm, code: code }).then(function (c) {
        if (!c.ok) {
          var msg = c.raison === 'amorce' ? 'Création refusée : le code d\'installation ne correspond pas aux règles publiées (ou un groupe existe déjà).' : 'Création impossible (' + (c.raison || 'erreur') + ').';
          A().dialog('Création impossible', '<p class="note" style="margin:0">' + esc(msg) + '</p>', [{ label: 'Retour', cls: 'sec', keep: true, fn: function () { dlgRegles(cfg, nomg, nomm); } }]);
          return;
        }
        st.actif = true; st.groupe = { id: gid, nom: nomg }; st.moi = { uid: '', nom: nomm, role: 'organisateur' };
        appel('connecter', { groupe: gid }).then(function (cc) {
          if (cc.ok) { st.moi.uid = cc.uid; delete st.erreur; saveSt(); rafraichirMembres(); demarre = false; init(); }
          A().closeDlg(); A().render();
          A().toast('Groupe « ' + nomg + ' » créé et synchronisé');
        });
      });
    });
  }
  function dlgRejoindre() {
    A().dialog('Rejoindre un groupe', '<p class="note" style="margin:0 0 8px">Colle le bloc d\'invitation reçu (il commence par « akiletour-sync: »).</p>' +
      '<textarea id="sy-inv" rows="6" aria-label="Invitation"></textarea>' +
      '<div class="sec-t">Ton prénom dans le groupe</div><input type="text" id="sy-nomm" aria-label="Ton prénom">',
      [{ label: 'Annuler', cls: 'sec' }, { label: 'Rejoindre', keep: true, fn: function () {
        var inv = lireInvitation(document.getElementById('sy-inv').value);
        var nomm = document.getElementById('sy-nomm').value.trim();
        if (!inv) { A().toast('Invitation non reconnue'); return; }
        if (!nomm) { A().toast('Donne ton prénom'); return; }
        st.config = inv.config; saveSt();
        var r = activerPont();
        if (!r.ok) { A().toast('Configuration refusée'); return; }
        A().toast('Inscription au groupe…');
        appel('connecter', { groupe: inv.gid }).then(function (cc) {
          if (!cc.ok) { A().toast('Connexion impossible (' + (cc.raison || '?') + ')'); return; }
          appel('rejoindre', { gid: inv.gid, code: inv.code, membre: nomm }).then(function (j) {
            if (!j.ok) {
              var msg = j.raison === 'invitation' ? 'Invitation refusée : code déjà utilisé, expiré ou inconnu. Redemande une invitation.' : 'Inscription impossible (' + (j.raison || 'erreur') + ').';
              A().dialog('Impossible de rejoindre', '<p class="note" style="margin:0">' + esc(msg) + '</p>', [{ label: 'Retour', cls: 'sec', keep: true, fn: dlgRejoindre }]);
              return;
            }
            st.actif = true; st.groupe = { id: inv.gid, nom: j.nom || inv.nom || 'Groupe' }; st.moi = { uid: cc.uid, nom: nomm, role: 'membre' };
            delete st.erreur; saveSt(); demarre = false; init();
            A().closeDlg(); A().render();
            A().toast('Tu es membre de « ' + st.groupe.nom + ' »');
          });
        });
      } }]);
  }
  function dlgInviter() {
    var code = codeSur(20); if (!code) return;
    appel('inviter', { groupe: st.groupe.id, code: code, jours: 3 }).then(function (r) {
      if (!r.ok) { A().toast('Invitation impossible (' + (r.raison || 'erreur') + ')'); return; }
      var txt = texteInvitation(code);
      var qr = '';
      try { var q = qrcode(0, 'M'); q.addData(txt.slice(txt.indexOf('akiletour-sync:'))); q.make(); qr = q.createDataURL(4, 8); } catch (e) { qr = ''; }
      A().dialog('Inviter un proche', '<p class="note" style="margin:0 0 8px">Envoie ce texte par le canal de ton choix (message, courriel…), ou fais scanner le QR : il contient le même bloc. Le code est à usage unique et expire dans 3 jours. Il ouvre le groupe, pas tes roues : tu choisis ensuite qui voit chaque roue.</p>' +
        (qr ? '<div style="text-align:center;margin:6px 0"><img src="' + qr + '" alt="QR de l\'invitation" style="width:190px;height:190px;image-rendering:pixelated"></div>' : '') +
        '<textarea id="sy-invt" rows="6" readonly aria-label="Texte d\'invitation">' + esc(txt) + '</textarea>',
        [{ label: 'Fermer', cls: 'sec' },
          { label: 'Copier', keep: true, fn: function () { A().copyText(txt); } },
          { label: 'Partager', keep: true, fn: function () { A().shareText(txt); } }]);
    });
  }

  /* ---- Guide de test pas à pas (version de démonstration synchro) ---- */
  function dlgGuide() {
    A().dialog('Guide de test — 1 : le matériel', '<div class="note" style="margin:0;line-height:1.5">' +
      '<p style="margin:0 0 8px">Cette appli « Akiletour test » s\'installe <b>à côté</b> de la version officielle, sans y toucher. Il faut <b>deux téléphones Android</b> : installe l\'APK sur les deux depuis la pré-release GitHub (lien reçu par message).</p>' +
      '<p style="margin:0">La synchro passe par un projet Firebase (plan gratuit Spark). Deux cas : le projet de test partagé est <b>déjà prêt</b>, ou tu crées <b>ton propre projet</b> — l\'assistant couvre les deux, captures d\'écran à l\'appui.</p></div>',
      [{ label: 'Fermer', cls: 'sec' },
        { label: 'Je crée le projet', keep: true, fn: function () { wizGuide('nouveau', 0); } },
        { label: 'Projet déjà prêt', keep: true, fn: function () { wizGuide('pret', 0); } }]);
  }
  function wizGuide(choix, i) {
    var toutes = etapesConsole(); var cons = choix === 'nouveau' ? toutes : [toutes[toutes.length - 1]];
    var fin = [
      { t: 'Téléphone A : créer le groupe', h: '<p style="margin:0 0 8px"><b>1.</b> Dans l\'appli : « Créer un groupe (organisateur) », suis l\'assistant (configuration, nom du groupe, prénom). Il affiche ensuite <b>les règles de sécurité</b> : « Copier les règles ».</p><p style="margin:0 0 8px"><b>2.</b> Console Firebase → Firestore → onglet <b>Règles</b> : remplace tout par ce texte, puis <b>Publier</b>. Rien à inventer ni à recopier à la main.</p><p style="margin:0"><b>3.</b> « Règles publiées : tester et créer » : le groupe est créé.</p>' + imgG('firestore-regles.jpg', 'Onglet Règles de Firestore') },
      { t: 'Téléphone B : rejoindre', h: '<p style="margin:0 0 8px">A envoie l\'invitation depuis « Inviter un proche » (texte ou QR code).</p><p style="margin:0"><b>B :</b> « Rejoindre un groupe », colle le bloc « akiletour-sync:… » ou scanne le QR, donne son prénom.</p>' },
      { t: 'Essayer la synchro', h: '<p style="margin:0 0 8px">A crée une roue et la partage (Réglages de la roue, « Partage avec le groupe ») ; B la voit apparaître. A valide un tour : il apparaît chez B. B marque une personne absente : A le voit. Coupe le wifi de B, valide un tour, remets le wifi : la synchro rattrape toute seule.</p><p style="margin:0"><b>Normal pendant l\'essai :</b> le badge « · attente » peut être tronqué et deux cartes peuvent se chevaucher : défauts visuels connus, sans effet sur la synchro. Un téléphone réinstallé redevient un nouveau membre : nouvelle invitation nécessaire.</p>' }
    ];
    var etapes = cons.concat(fin), total = etapes.length + 1;
    var e = etapes[i];
    var b = [{ label: 'Fermer', cls: 'sec' },
      { label: 'Précédent', cls: 'sec', keep: true, fn: i > 0 ? function () { wizGuide(choix, i - 1); } : dlgGuide }];
    if (i < etapes.length - 1) b.push({ label: 'Suivant', keep: true, fn: function () { wizGuide(choix, i + 1); } });
    A().dialog('Guide — étape ' + (i + 2) + '/' + total + ' : ' + e.t, '<div class="note" style="margin:0;line-height:1.45">' + e.h + '</div>', b);
  }

  /* ---- Section « Partage avec le groupe » de l'écran Réglages d'une roue ---- */
  function partageSection(t) {
    if (!PONT || !st.actif || !st.groupe) return '';
    var h = '<div class="sec-t">Partage avec le groupe « ' + esc(st.groupe.nom) + ' »</div>';
    if (t.sync && t.sync.retire) {
      return h + '<p class="note">Cette roue n\'est plus synchronisée (partage retiré). Elle continue en local.</p>';
    }
    if (!t.sync) {
      if (!t.people.length || !t.tasks.length) return h + '<p class="note">Ajoute des personnes et des options avant de partager.</p>';
      var mc = (st.membresCache || []).filter(function (m) { return m.uid !== st.moi.uid; });
      h += '<p class="note">Partagée, cette roue est copiée dans le groupe avec ses personnes, ses options et ses tours validés. Tu choisis qui la voit, et chacun la voit évoluer en direct.</p>';
      if (!mc.length) h += '<p class="note">Aucun autre membre pour l\'instant : invite d\'abord un proche depuis l\'écran Synchronisation.</p>';
      else h += mc.map(function (m) { return '<label class="chk"><input type="checkbox" data-sym="' + esc(m.uid) + '" checked> ' + esc(m.nom) + '</label>'; }).join('');
      h += '<button class="fab" data-act="sypartager"' + (mc.length ? '' : ' disabled') + '>Partager cette roue</button>';
      return h;
    }
    if (!t.sync.proprietaire) {
      return h + '<p class="note">Roue synchronisée, partagée par ' + esc(nomMembre(t.sync.par || '')) + '. Les tours validés arrivent et partent en direct.</p>';
    }
    var mc2 = st.membresCache || [];
    h += '<p class="note">Roue partagée : tu en es le propriétaire. Choisis qui la voit :</p>' +
      mc2.map(function (m) {
        if (m.uid === st.moi.uid) return '';
        var on = t.sync.acces && t.sync.acces.indexOf(m.uid) >= 0;
        return '<label class="chk"><input type="checkbox" data-sya="' + esc(m.uid) + '"' + (on ? ' checked' : '') + '> ' + esc(m.nom) + '</label>';
      }).join('') +
      '<button class="fab sec" data-act="syacces">Mettre à jour les accès</button>' +
      '<button class="fab warn" data-act="syretirer">Retirer cette roue du groupe</button>';
    return h;
  }

  /* ---- Actions (data-act="sy…") ---- */
  function action(a, el, t) {
    if (a === 'sycreer') dlgCreer();
    else if (a === 'syrejoindre') dlgRejoindre();
    else if (a === 'syguide') dlgGuide();
    else if (a === 'syinviter') dlgInviter();
    else if (a === 'symembres') rafraichirMembres().then(function () { A().render(); });
    else if (a === 'syexclure') {
      A().confirmBox('Retirer ' + el.getAttribute('data-n') + ' du groupe ? Il ne verra plus rien et ne pourra plus écrire. Ce que son téléphone a déjà reçu reste chez lui.', 'Retirer', function () {
        appel('retirerMembre', { groupe: st.groupe.id, uid: el.getAttribute('data-u') }).then(function (r) {
          A().toast(r.ok ? 'Membre retiré' : 'Retrait impossible (' + (r.raison || 'erreur') + ')');
          rafraichirMembres().then(function () { A().render(); });
        });
      });
    }
    else if (a === 'syquitter') {
      A().confirmBox('Quitter le groupe « ' + st.groupe.nom + ' » ? Les roues des autres restent sur ce téléphone mais ne sont plus synchronisées.', 'Quitter', function () {
        appel('quitterGroupe', { groupe: st.groupe.id }).then(function () { stopper(true); });
      });
    }
    else if (a === 'systop') {
      A().confirmBox('Désactiver la synchro sur ce téléphone ? Plus rien ne part ni n\'arrive. Tes roues partagées restent visibles des autres membres tant que tu ne les as pas retirées du groupe.', 'Désactiver', function () { stopper(false); });
    }
    else if (a === 'sypartager' && t) {
      var uids = [].slice.call(document.querySelectorAll('[data-sym]')).filter(function (e) { return e.checked; }).map(function (e) { return e.getAttribute('data-sym'); });
      if (!uids.length) { A().toast('Choisis au moins un membre'); return; }
      partagerRoue(t, uids, function () { A().render(); });
    }
    else if (a === 'syacces' && t && t.sync) {
      var coches = [].slice.call(document.querySelectorAll('[data-sya]')).filter(function (e) { return e.checked; }).map(function (e) { return e.getAttribute('data-sya'); });
      var avant = t.sync.acces || [];
      var ajouter = coches.filter(function (u) { return avant.indexOf(u) < 0; });
      var retirer = avant.filter(function (u) { return coches.indexOf(u) < 0; });
      if (!ajouter.length && !retirer.length) { A().toast('Aucun changement'); return; }
      appel('acces', { groupe: st.groupe.id, roue: t.sync.roue, ajouter: ajouter, retirer: retirer }).then(function (r) {
        if (r.ok) { t.sync.acces = coches; A().save(); A().render(); A().toast('Accès mis à jour'); }
        else A().toast('Mise à jour impossible (' + (r.raison || 'erreur') + ')');
      });
    }
    else if (a === 'syretirer' && t && t.sync) {
      A().confirmBox('Retirer « ' + t.name + ' » du groupe ? Les autres membres gardent leur copie locale mais ne reçoivent plus rien.', 'Retirer du groupe', function () {
        appel('retirerRoue', { groupe: st.groupe.id, roue: t.sync.roue }).then(function (r) {
          if (r.ok) { t.sync = null; A().save(); A().render(); A().toast('Roue retirée du groupe'); }
          else A().toast('Retrait impossible (' + (r.raison || 'erreur') + ')');
        });
      });
    }
  }

  /* Désactivation : tout est coupé, les roues gardent leurs données en local. */
  function stopper(resteDansGroupe) {
    try { PONT.desactiver(); } catch (e) { }
    A().getState().tours.forEach(function (t) { if (t.sync) t.sync.retire = true; });
    st = { actif: false }; saveSt();
    demarre = false;
    A().save(); A().render();
    A().toast(resteDansGroupe ? 'Groupe quitté, synchro désactivée' : 'Synchro désactivée');
  }

  /* Badge sur les cartes de l'accueil */
  function badge(t) {
    if (!t.sync) return '';
    if (t.sync.retire) return ' · synchro retirée';
    return ' · synchronisée';
  }

  window.AkSync = {
    disponible: function () { return !!PONT; },
    /* Identite d'installation : uid d'authentification du membre local (mis en cache a
       l'activation/jointure ; le pont natif en secours). */
    uid: function () { return (st.moi && st.moi.uid) || (PONT ? PONT.uid() : '') },
    actif: function () { return !!(st && st.actif && st.groupe); },
    init: init,
    render: render,
    action: action,
    valider: valider,
    majRoue: majRoue,
    partageSection: partageSection,
    badge: badge,
    annulationPossible: function (t) { return !t.sync || t.sync.proprietaire; },
    retirerTourGroupe: function (t, n) { return appel('retirerTour', { groupe: st.groupe.id, roue: t.sync.roue, numero: String(n) }); },
    reglesTexte: reglesTexte,
    lireConfig: lireConfig,
    lireInvitation: lireInvitation,
    texteInvitation: texteInvitation,
    codeAleatoire: codeAleatoire,
    _etat: function () { return st; }
  };
})();
