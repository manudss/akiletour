package app.akiletour;

import android.content.Context;
import android.util.Log;
import android.webkit.JavascriptInterface;
import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.Timestamp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.DocumentSnapshot;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreException;
import com.google.firebase.firestore.ListenerRegistration;
import com.google.firebase.firestore.MetadataChanges;
import com.google.firebase.firestore.QuerySnapshot;
import com.google.firebase.firestore.WriteBatch;
import java.util.ArrayList;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Pont de synchro optionnelle. Rien n'est initialisé tant que l'utilisateur n'a pas activé la synchro :
    le fournisseur d'initialisation automatique de Firebase est retiré du manifeste, FirebaseApp n'existe
    pas avant activer(). Toutes les opérations réseau passent par appel(cb, action, paramsJson) :
    elles tournent sur un fil dédié et renvoient leur résultat à la page via window.__syncRes(cb, json).
    Les changements en direct arrivent via window.__syncEvt(json). */
public class SyncBridge {
    static final String NOM = "akiletour-sync";
    private final Context ctx;
    private final ExecutorService fil = Executors.newSingleThreadExecutor();

    /** Émetteur vers la page : la coque y branche web.evaluateJavascript. */
    public interface Emetteur { void envoyer(String js); }
    private volatile Emetteur emetteur;
    public void setEmetteur(Emetteur e) { emetteur = e; }

    private final Map<String, ListenerRegistration> ecoutes = new HashMap<>();
    /* Vrai uniquement quand la synchro vise l'émulateur de test (données fictives) :
       la journalisation verbeuse ne doit jamais se retrouver dans une version livrée. */
    private boolean modeEssai;

    public SyncBridge(Context c) { ctx = c.getApplicationContext(); }

    private FirebaseApp app() {
        List<FirebaseApp> l = FirebaseApp.getApps(ctx);
        for (FirebaseApp a : l) if (NOM.equals(a.getName())) return a;
        return null;
    }
    private FirebaseFirestore fs() {
        FirebaseApp a = app();
        if (a == null) return null;
        FirebaseFirestore f = FirebaseFirestore.getInstance(a);
        /* Journalisation SDK réservée au mode essai (émulateur, données fictives) :
           jamais dans une version livrée. */
        if (modeEssai) { try { f.setLoggingEnabled(true); } catch (Exception ignored) { } }
        return f;
    }
    private FirebaseAuth auth() { FirebaseApp a = app(); return a == null ? null : FirebaseAuth.getInstance(a); }

    /** État : {"initialise":false} tant que la synchro n'est pas activée. */
    @JavascriptInterface
    public String etat() {
        try {
            JSONObject o = new JSONObject();
            o.put("initialise", app() != null);
            o.put("apps", FirebaseApp.getApps(ctx).size());
            return o.toString();
        } catch (Exception e) { return "{\"initialise\":false,\"erreur\":true}"; }
    }

    /** Active la synchro avec la configuration saisie ou importée : {"apiKey","appId","projectId"[, "emulateur":"hote"]}.
        "emulateur" ne sert qu'aux essais en CI : jamais rempli dans une version livrée. */
    @JavascriptInterface
    public synchronized String activer(String configJson) {
        try {
            JSONObject c = new JSONObject(configJson);
            String k = c.optString("apiKey"), a = c.optString("appId"), p = c.optString("projectId");
            if (k.isEmpty() || a.isEmpty() || p.isEmpty()) return "{\"ok\":false,\"raison\":\"configuration incomplète\"}";
            if (app() == null) {
                FirebaseOptions o = new FirebaseOptions.Builder().setApiKey(k).setApplicationId(a).setProjectId(p).build();
                FirebaseApp fa = FirebaseApp.initializeApp(ctx, o, NOM);
                String emu = c.optString("emulateur");
                if (!emu.isEmpty()) {
                    FirebaseAuth.getInstance(fa).useEmulator(emu, 19099);
                    FirebaseFirestore.getInstance(fa).useEmulator(emu, 18080);
                    modeEssai = true;
                }
            }
            return "{\"ok\":true}";
        } catch (Exception e) { return "{\"ok\":false,\"raison\":\"configuration illisible\"}"; }
    }

    /** Coupe la synchro : écoutes arrêtées, application Firebase supprimée, données locales non touchées. */
    @JavascriptInterface
    public synchronized boolean desactiver() {
        synchronized (ecoutes) {
            for (ListenerRegistration r : ecoutes.values()) r.remove();
            ecoutes.clear();
        }
        FirebaseApp a = app();
        if (a != null) a.delete();
        return app() == null;
    }

    /* ---------- Répartition asynchrone ---------- */

    /** Point d'entrée unique des opérations de synchro. Résultat : window.__syncRes(cb, json). */
    @JavascriptInterface
    public void appel(final String cb, final String action, final String paramsJson) {
        fil.execute(new Runnable() { public void run() {
            String res;
            try { res = executer(action, paramsJson == null ? "{}" : paramsJson); }
            catch (Exception e) { res = erreur(e); }
            repondre(cb, res);
        } });
    }

    private void repondre(String cb, String json) {
        Emetteur e = emetteur;
        if (e != null) e.envoyer("window.__syncRes&&window.__syncRes(" + JSONObject.quote(cb) + "," + json + ")");
    }
    private void evenement(String json) {
        Emetteur e = emetteur;
        if (e != null) e.envoyer("window.__syncEvt&&window.__syncEvt(" + json + ")");
    }

    /* Traduit une erreur en raison stable pour la page. Chaque niveau de cause est testé :
       Tasks.await enveloppe dans ExecutionException, et FirebaseFirestoreException enveloppe
       elle-même l'exception gRPC — dérouler jusqu'à la racine la raterait. */
    private static String codeErreur(Throwable t) {
        for (Throwable r = t; r != null && r.getCause() != r; r = r.getCause()) {
            if (r instanceof FirebaseFirestoreException) {
                switch (((FirebaseFirestoreException) r).getCode()) {
                    case PERMISSION_DENIED: return "refuse";
                    case ALREADY_EXISTS: return "existe";
                    case UNAVAILABLE: case DEADLINE_EXCEEDED: return "reseau";
                    case RESOURCE_EXHAUSTED: return "quota";
                    case NOT_FOUND: return "introuvable";
                    case UNAUTHENTICATED: return "auth";
                    default: return "erreur";
                }
            }
            // io.grpc n'est pas une dépendance de compilation (transitif exécution via Firestore) :
            // le statut est lu par introspection, sans lien direct avec les classes gRPC.
            String cn = r.getClass().getName();
            if (cn.equals("io.grpc.StatusException") || cn.equals("io.grpc.StatusRuntimeException")) {
                String c = "";
                try {
                    Object st = r.getClass().getMethod("getStatus").invoke(r);
                    Object code = st.getClass().getMethod("getCode").invoke(st);
                    c = String.valueOf(code);
                } catch (Exception ignore) { }
                switch (c) {
                    case "PERMISSION_DENIED": return "refuse";
                    case "ALREADY_EXISTS": return "existe";
                    case "UNAVAILABLE": case "DEADLINE_EXCEEDED": return "reseau";
                    case "RESOURCE_EXHAUSTED": return "quota";
                    case "NOT_FOUND": return "introuvable";
                    case "UNAUTHENTICATED": return "auth";
                    default: break;
                }
            }
            if (r instanceof java.util.concurrent.TimeoutException) return "delai";
        }
        String m = String.valueOf(t.getMessage());
        if (m.contains("NETWORK") || m.contains("Unable to resolve host") || m.contains("UNAVAILABLE")) return "reseau";
        if (m.contains("PERMISSION_DENIED")) return "refuse";
        return "erreur";
    }
    private static String detailErreur(Throwable t) {
        Throwable r = t;
        while (r.getCause() != null && r.getCause() != r) r = r.getCause();
        return codeErreur(t) + " (" + r.getClass().getSimpleName() + ")";
    }
    private static String erreur(Throwable t) {
        try {
            JSONObject o = new JSONObject();
            o.put("ok", false); o.put("raison", codeErreur(t));
            String m = String.valueOf(t.getMessage());
            o.put("detail", m.length() > 200 ? m.substring(0, 200) : m);
            return o.toString();
        } catch (Exception x) { return "{\"ok\":false,\"raison\":\"erreur\"}"; }
    }

    private static <X> X attente(Task<X> t) throws Exception { return Tasks.await(t, 25, java.util.concurrent.TimeUnit.SECONDS); }

    /* Conversion JSON <-> Map pour Firestore. */
    private static Object versJava(Object o) {
        if (o == null || o == JSONObject.NULL) return null;
        if (o instanceof JSONObject) {
            JSONObject j = (JSONObject) o; Map<String, Object> m = new HashMap<>();
            for (Iterator<String> it = j.keys(); it.hasNext(); ) { String k = it.next(); m.put(k, versJava(j.opt(k))); }
            return m;
        }
        if (o instanceof JSONArray) {
            JSONArray j = (JSONArray) o; List<Object> l = new ArrayList<>();
            for (int i = 0; i < j.length(); i++) l.add(versJava(j.opt(i)));
            return l;
        }
        return o;
    }
    @SuppressWarnings("unchecked")
    private static Map<String, Object> versMap(JSONObject j) { return (Map<String, Object>) versJava(j); }

    private String executer(String action, String paramsJson) throws Exception {
        JSONObject p = new JSONObject(paramsJson);
        FirebaseFirestore f = fs();
        if (f == null) return "{\"ok\":false,\"raison\":\"inactive\"}";
        String gid = p.optString("groupe");
        switch (action) {
            case "connecter": {
                FirebaseAuth au = auth();
                if (au.getCurrentUser() != null) return "{\"ok\":true,\"uid\":" + JSONObject.quote(au.getCurrentUser().getUid()) + ",\"connu\":true}";
                String uid = attente(au.signInAnonymously()).getUser().getUid();
                return "{\"ok\":true,\"uid\":" + JSONObject.quote(uid) + ",\"connu\":false}";
            }
            case "sante": return sante(f, gid);
            case "creerGroupe": return creerGroupe(f, p);
            case "inviter": return inviter(f, gid, p);
            case "rejoindre": return rejoindre(f, p);
            case "membres": return membres(f, gid);
            case "quitterGroupe": return quitterGroupe(f, gid);
            case "retirerMembre": return retirerMembre(f, gid, p);
            case "partagerRoue": return partagerRoue(f, gid, p);
            case "majRoue": return majRoue(f, gid, p);
            case "acces": return acces(f, gid, p);
            case "retirerRoue": return retirerRoue(f, gid, p);
            case "validerTour": return validerTour(f, gid, p);
            case "validerTourHorsLigne": return validerTourHorsLigne(f, gid, p);
            case "lireTour": return lireTour(f, gid, p);
            case "retirerTour": return retirerTour(f, gid, p);
            case "ecouterPartages": return ecouterPartages(f, gid);
            case "ecouterRoue": return ecouterRoue(f, gid, p);
            case "ecouterTours": return ecouterTours(f, gid, p);
            case "arreterEcoute": return arreterEcoute(p);
            default: return "{\"ok\":false,\"raison\":\"action inconnue\"}";
        }
    }

    private DocumentReference groupe(FirebaseFirestore f, String gid) { return f.collection("groupes").document(gid); }
    @android.webkit.JavascriptInterface
    public String uid() { FirebaseAuth au = auth(); return au != null && au.getCurrentUser() != null ? au.getCurrentUser().getUid() : ""; }

    /* Test de santé : connexion, écriture/lecture de sa propre fiche, et refus attendus. */
    private String sante(FirebaseFirestore f, String gid) throws Exception {
        JSONArray etapes = new JSONArray();
        FirebaseAuth au = auth();
        if (au.getCurrentUser() == null) attente(au.signInAnonymously());
        String uid = uid();
        etapes.put(nommer("connexion anonyme", !uid.isEmpty(), uid));
        try {
            DocumentReference s = f.collection("sante").document(uid);
            attente(s.set(versMap(new JSONObject().put("ok", true).put("ts", System.currentTimeMillis()))));
            DocumentSnapshot d = attente(s.get());
            etapes.put(nommer("écriture et lecture de sa fiche de test", d.exists() && d.getBoolean("ok") == Boolean.TRUE, ""));
        } catch (Exception e) { etapes.put(nommer("écriture et lecture de sa fiche de test", false, codeErreur(e))); }
        try { attente(f.collection("groupes").document("sonde-inexistante").get()); etapes.put(nommer("lecture d'un groupe sans être membre refusée", false, "acceptée")); }
        catch (Exception e) { etapes.put(nommer("lecture d'un groupe sans être membre refusée", "refuse".equals(codeErreur(e)), detailErreur(e))); }
        try { attente(f.collection("installation").document("amorce").get()); etapes.put(nommer("code d'installation illisible", false, "lisible")); }
        catch (Exception e) { etapes.put(nommer("code d'installation illisible", "refuse".equals(codeErreur(e)), detailErreur(e))); }
        boolean ok = true;
        for (int i = 0; i < etapes.length(); i++) ok = ok && etapes.getJSONObject(i).getBoolean("ok");
        return new JSONObject().put("ok", ok).put("etapes", etapes).toString();
    }
    private static JSONObject nommer(String nom, boolean ok, String detail) {
        JSONObject o = new JSONObject();
        try { o.put("nom", nom); o.put("ok", ok); o.put("detail", detail); } catch (Exception ignored) { }
        return o;
    }

    /* Création du groupe par l'organisateur : amorce + groupe + sa fiche membre, en une seule opération. */
    private String creerGroupe(FirebaseFirestore f, JSONObject p) throws Exception {
        String gid = p.optString("gid"), nom = p.optString("nom"), membre = p.optString("membre"), code = p.optString("code");
        if (gid.isEmpty() || nom.isEmpty() || membre.isEmpty() || code.isEmpty()) return "{\"ok\":false,\"raison\":\"paramètres\"}";
        String uid = uid();
        WriteBatch w = f.batch();
        w.set(f.collection("installation").document("amorce"), versMap(new JSONObject().put("code", code)));
        DocumentReference g = groupe(f, gid);
        w.set(g, versMap(new JSONObject().put("nom", nom).put("organisateur", uid)));
        w.set(g.collection("membres").document(uid), versMap(new JSONObject().put("nom", membre).put("role", "organisateur").put("code", "-")));
        try { attente(w.commit()); }
        catch (Exception e) {
            if ("refuse".equals(codeErreur(e))) return "{\"ok\":false,\"raison\":\"amorce\"}";
            throw e;
        }
        return new JSONObject().put("ok", true).put("groupe", gid).toString();
    }

    /* Invitation : code long aléatoire côté appli, document à usage unique avec expiration. */
    private String inviter(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String code = p.optString("code");
        int jours = p.optInt("jours", 3);
        if (code.isEmpty()) return "{\"ok\":false,\"raison\":\"paramètres\"}";
        Timestamp expire = new Timestamp(new Date(System.currentTimeMillis() + jours * 86400000L));
        Map<String, Object> m = new HashMap<>();
        m.put("utilise", false); m.put("expire", expire); m.put("par", uid());
        attente(groupe(f, gid).collection("invitations").document(code).set(m));
        return new JSONObject().put("ok", true).put("code", code).put("expire", expire.toDate().getTime()).toString();
    }

    /* Rejoindre : inscription du membre et consommation de l'invitation dans le même lot. */
    private String rejoindre(FirebaseFirestore f, JSONObject p) throws Exception {
        String gid = p.optString("gid"), code = p.optString("code"), membre = p.optString("membre");
        String uid = uid();
        DocumentReference g = groupe(f, gid);
        WriteBatch w = f.batch();
        w.set(g.collection("membres").document(uid), versMap(new JSONObject().put("nom", membre).put("role", "membre").put("code", code)));
        Map<String, Object> maj = new HashMap<>();
        maj.put("utilise", true); maj.put("utilisePar", uid);
        w.update(g.collection("invitations").document(code), maj);
        try { attente(w.commit()); }
        catch (Exception e) {
            String c = codeErreur(e);
            if ("refuse".equals(c)) return "{\"ok\":false,\"raison\":\"invitation\"}";
            throw e;
        }
        DocumentSnapshot d = attente(g.get());
        return new JSONObject().put("ok", true).put("groupe", gid).put("nom", d.getString("nom")).toString();
    }

    private String membres(FirebaseFirestore f, String gid) throws Exception {
        QuerySnapshot q = attente(groupe(f, gid).collection("membres").get());
        JSONArray arr = new JSONArray();
        for (DocumentSnapshot d : q.getDocuments()) {
            arr.put(new JSONObject().put("uid", d.getId()).put("nom", d.getString("nom")).put("role", d.getString("role")));
        }
        return new JSONObject().put("ok", true).put("membres", arr).toString();
    }

    /* Quitter le groupe : retire sa fiche membre. Les roues partagées par d'autres restent chez eux. */
    private String quitterGroupe(FirebaseFirestore f, String gid) throws Exception {
        attente(groupe(f, gid).collection("membres").document(uid()).delete());
        return "{\"ok\":true}";
    }

    private String retirerMembre(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String cible = p.optString("uid");
        if (cible.isEmpty() || cible.equals(uid())) return "{\"ok\":false,\"raison\":\"paramètres\"}";
        attente(groupe(f, gid).collection("membres").document(cible).delete());
        return "{\"ok\":true}";
    }

    /* Partage d'une roue : fiche de configuration + accès, puis annonces dans les fiches des membres. */
    private String partagerRoue(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String rid = p.optString("roue"), nom = p.optString("nom");
        JSONObject config = p.optJSONObject("config");
        JSONArray uids = p.optJSONArray("uids");
        if (rid.isEmpty() || config == null || uids == null) return "{\"ok\":false,\"raison\":\"paramètres\"}";
        String uid = uid();
        DocumentReference r = groupe(f, gid).collection("roues").document(rid);
        Map<String, Object> roue = new HashMap<>();
        roue.put("nom", nom); roue.put("proprietaire", uid); roue.put("config", versJava(config));
        WriteBatch w = f.batch();
        w.set(r, roue);
        Map<String, Object> acc = new HashMap<>(); acc.put("ok", true);
        w.set(r.collection("acces").document(uid), acc);
        for (int i = 0; i < uids.length(); i++) {
            String u = uids.getString(i);
            if (!u.equals(uid)) w.set(r.collection("acces").document(u), acc);
        }
        attente(w.commit());
        annoncer(f, gid, rid, uids, true);
        return new JSONObject().put("ok", true).put("roue", rid).toString();
    }

    /* Annonce (ou retire) la roue dans la fiche de chaque membre concerné, pour qu'elle apparaisse chez lui. */
    private void annoncer(FirebaseFirestore f, String gid, String rid, JSONArray uids, boolean ajout) throws Exception {
        String uid = uid();
        for (int i = 0; i < uids.length(); i++) {
            String u = uids.getString(i);
            if (u.equals(uid)) continue;
            DocumentReference d = groupe(f, gid).collection("membres").document(u).collection("partages").document(rid);
            if (ajout) { Map<String, Object> m = new HashMap<>(); m.put("par", uid); attente(d.set(m)); }
            else attente(d.delete());
        }
    }

    private String majRoue(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String rid = p.optString("roue"), nom = p.optString("nom");
        JSONObject config = p.optJSONObject("config");
        Map<String, Object> maj = new HashMap<>();
        maj.put("nom", nom); maj.put("config", versJava(config));
        attente(groupe(f, gid).collection("roues").document(rid).update(maj));
        return "{\"ok\":true}";
    }

    private String acces(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String rid = p.optString("roue");
        JSONArray ajouter = p.optJSONArray("ajouter"), retirer = p.optJSONArray("retirer");
        DocumentReference r = groupe(f, gid).collection("roues").document(rid);
        Map<String, Object> acc = new HashMap<>(); acc.put("ok", true);
        if (ajouter != null) for (int i = 0; i < ajouter.length(); i++) attente(r.collection("acces").document(ajouter.getString(i)).set(acc));
        if (retirer != null) for (int i = 0; i < retirer.length(); i++) attente(r.collection("acces").document(retirer.getString(i)).delete());
        if (ajouter != null) annoncer(f, gid, rid, ajouter, true);
        if (retirer != null) annoncer(f, gid, rid, retirer, false);
        return "{\"ok\":true}";
    }

    /* Retrait d'une roue du groupe par son propriétaire : la roue et ses accès ; les copies locales des membres restent. */
    private String retirerRoue(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        String rid = p.optString("roue");
        DocumentReference r = groupe(f, gid).collection("roues").document(rid);
        QuerySnapshot q = attente(r.collection("acces").get());
        JSONArray uids = new JSONArray();
        for (DocumentSnapshot d : q.getDocuments()) { uids.put(d.getId()); attente(d.getReference().delete()); }
        attente(r.delete());
        annoncer(f, gid, rid, uids, false);
        return "{\"ok\":true}";
    }

    /* Validation en ligne : création seule par transaction (le premier gagne). */
    private String validerTour(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        final DocumentReference d = groupe(f, gid).collection("roues").document(p.optString("roue"))
            .collection("tours").document(p.optString("numero"));
        final Map<String, Object> donnees = new HashMap<>();
        donnees.put("numero", p.optString("numero"));
        donnees.put("options", versJava(p.optJSONObject("options")));
        donnees.put("auteur", uid());
        try {
            attente(f.runTransaction(new com.google.firebase.firestore.Transaction.Function<Void>() {
                public Void apply(com.google.firebase.firestore.Transaction t) throws FirebaseFirestoreException {
                    if (t.get(d).exists()) throw new FirebaseFirestoreException("déjà accepté", FirebaseFirestoreException.Code.ALREADY_EXISTS);
                    t.set(d, donnees);
                    return null;
                }
            }));
        } catch (Exception e) {
            String c = codeErreur(e);
            if ("existe".equals(c)) return "{\"ok\":false,\"raison\":\"existe\"}";
            if ("reseau".equals(c)) return "{\"ok\":false,\"raison\":\"reseau\"}";
            if ("refuse".equals(c)) return "{\"ok\":false,\"raison\":\"refuse\"}";
            throw e;
        }
        return "{\"ok\":true}";
    }

    /* Validation hors ligne : écriture mise en file par la bibliothèque, appliquée au retour du réseau.
       Si un autre membre a gagné entre-temps, les règles refusent l'écrasement (non propriétaire)
       et ce pont prévient la page, qui adopte le résultat officiel. */
    private String validerTourHorsLigne(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        final String rid = p.optString("roue"), numero = p.optString("numero");
        DocumentReference d = groupe(f, gid).collection("roues").document(rid).collection("tours").document(numero);
        Map<String, Object> donnees = new HashMap<>();
        donnees.put("numero", numero);
        donnees.put("options", versJava(p.optJSONObject("options")));
        donnees.put("auteur", uid());
        d.set(donnees).addOnCompleteListener(t -> {
            if (!t.isSuccessful()) {
                String c = codeErreur(t.getException() != null ? t.getException() : new Exception("inconnue"));
                try { evenement(new JSONObject().put("type", "tourRefuse").put("roue", rid).put("numero", numero).put("raison", c).toString()); }
                catch (Exception ignored) { }
            }
        });
        return "{\"ok\":true,\"file\":true}";
    }

    private String lireTour(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        DocumentSnapshot d = attente(groupe(f, gid).collection("roues").document(p.optString("roue"))
            .collection("tours").document(p.optString("numero")).get());
        if (!d.exists()) return "{\"ok\":false,\"raison\":\"introuvable\"}";
        JSONObject o = new JSONObject().put("ok", true).put("auteur", d.getString("auteur"));
        Object opts = d.get("options");
        o.put("options", opts == null ? JSONObject.NULL : new JSONObject((Map<String, Object>) opts));
        return o.toString();
    }

    /* Correction par le propriétaire de la roue : retirer un tour validé. */
    private String retirerTour(FirebaseFirestore f, String gid, JSONObject p) throws Exception {
        attente(groupe(f, gid).collection("roues").document(p.optString("roue"))
            .collection("tours").document(p.optString("numero")).delete());
        return "{\"ok\":true}";
    }

    /* ---------- Écoutes en direct ---------- */

    /* Code d'erreur d'écoute sans donnée : PERMISSION_DENIED, UNAVAILABLE, classe... */
    private static String codeEcoute(Exception err) {
        if (err == null) return "snapshot nul";
        if (err instanceof FirebaseFirestoreException) return ((FirebaseFirestoreException) err).getCode().name();
        return err.getClass().getSimpleName();
    }

    private String demarrerEcoute(String cle, ListenerRegistration r) {
        synchronized (ecoutes) {
            ListenerRegistration ancien = ecoutes.get(cle);
            if (ancien != null) ancien.remove();
            ecoutes.put(cle, r);
        }
        return "{\"ok\":true}";
    }

    /* Les roues annoncées à ce membre. */
    private String ecouterPartages(FirebaseFirestore f, String gid) {
        ListenerRegistration r = groupe(f, gid).collection("membres").document(uid()).collection("partages")
            .addSnapshotListener((snap, err) -> {
                if (err != null || snap == null) { Log.i("akiletour", "ecouterPartages : erreur d'ecoute " + codeEcoute(err)); return; }
                JSONArray ids = new JSONArray();
                for (DocumentSnapshot d : snap.getDocuments()) ids.put(d.getId());
                try { evenement(new JSONObject().put("type", "partages").put("roues", ids).toString()); } catch (Exception ignored) { }
            });
        return demarrerEcoute("partages", r);
    }

    private String ecouterRoue(FirebaseFirestore f, String gid, JSONObject p) {
        final String rid = p.optString("roue");
        ListenerRegistration r = groupe(f, gid).collection("roues").document(rid)
            .addSnapshotListener((snap, err) -> {
                if (err != null || snap == null) { Log.i("akiletour", "ecouterRoue : erreur d'ecoute " + codeEcoute(err)); return; }
                try {
                    JSONObject o = new JSONObject().put("type", "roue").put("roue", rid).put("existe", snap.exists());
                    if (snap.exists()) {
                        o.put("nom", snap.getString("nom"));
                        o.put("proprietaire", snap.getString("proprietaire"));
                        Object cfg = snap.get("config");
                        o.put("config", cfg == null ? JSONObject.NULL : new JSONObject((Map<String, Object>) cfg));
                    }
                    evenement(o.toString());
                } catch (Exception ignored) { }
            });
        return demarrerEcoute("roue:" + rid, r);
    }

    private String ecouterTours(FirebaseFirestore f, String gid, JSONObject p) {
        final String rid = p.optString("roue");
        /* MetadataChanges.INCLUDE : la confirmation serveur d'une écriture en file est un
           changement de métadonnée seule (hasPendingWrites passe à faux, données identiques).
           Sans INCLUDE (défaut EXCLUDE), cet événement n'arrive jamais au listener et le
           marqueur d'attente ne serait jamais levé après une reprise hors ligne. */
        ListenerRegistration r = groupe(f, gid).collection("roues").document(rid).collection("tours")
            .addSnapshotListener(MetadataChanges.INCLUDE, (snap, err) -> {
                if (err != null || snap == null) {
                    /* Erreur toujours visible, code seulement : pas de donnée dans les journaux. */
                    Log.i("akiletour", "ecouterTours : erreur d'ecoute " + codeEcoute(err));
                    return;
                }
                try {
                    JSONArray arr = new JSONArray();
                    StringBuilder sb = new StringBuilder();
                    for (DocumentSnapshot d : snap.getDocuments()) {
                        boolean att = d.getMetadata().hasPendingWrites();
                        sb.append(d.getId()).append(att ? "(att)" : "").append(' ');
                        JSONObject o = new JSONObject().put("numero", d.getId()).put("auteur", d.getString("auteur"))
                            .put("enAttente", att);
                        Object opts = d.get("options");
                        o.put("options", opts == null ? JSONObject.NULL : new JSONObject((Map<String, Object>) opts));
                        arr.put(o);
                    }
                    if (modeEssai) Log.i("akiletour", "ecouterTours : " + snap.getDocuments().size() + " tour(s) [" + sb.toString().trim()
                        + "] cache=" + snap.getMetadata().isFromCache() + " attente=" + snap.getMetadata().hasPendingWrites());
                    evenement(new JSONObject().put("type", "tours").put("roue", rid).put("tours", arr).toString());
                } catch (Exception e) { Log.i("akiletour", "ecouterTours : exception " + e.getClass().getSimpleName()); }
            });
        return demarrerEcoute("tours:" + rid, r);
    }

    private String arreterEcoute(JSONObject p) {
        String cle = p.optString("cle");
        synchronized (ecoutes) {
            if (cle.isEmpty()) {
                for (ListenerRegistration r : ecoutes.values()) r.remove();
                ecoutes.clear();
            } else {
                ListenerRegistration r = ecoutes.remove(cle);
                if (r != null) r.remove();
            }
        }
        return "{\"ok\":true}";
    }
}
