package app.akiletour.synctestsdk;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;
import android.webkit.WebView;
import com.google.android.gms.tasks.Tasks;
import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.Timestamp;
import com.google.firebase.auth.FirebaseAuth;
import com.google.firebase.firestore.DocumentReference;
import com.google.firebase.firestore.FirebaseFirestore;
import com.google.firebase.firestore.FirebaseFirestoreException;
import com.google.firebase.firestore.ListenerRegistration;
import com.google.firebase.firestore.WriteBatch;
import java.util.Date;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Essai du SDK Firebase Android (Auth + Firestore, écouteurs en direct) contre l'émulateur, avec un WebView qui reçoit les mises à jour. */
public class MainActivity extends Activity {
    static final String T = "AKISDK";
    int ko = 0;
    WebView web;

    void ok(String nom, boolean cond, String detail) {
        if (cond) Log.i(T, "ok: " + nom + (detail.isEmpty() ? "" : " (" + detail + ")"));
        else { ko++; Log.e(T, "ECHEC: " + nom + " " + detail); }
    }

    static volatile boolean demarre = false;
    static String RK, RP, RA, RC; // mode vrai projet : transmis par l'intent, jamais dans le dépôt
    static String GID = "g1";
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        RK = getIntent().getStringExtra("cle"); RP = getIntent().getStringExtra("projet"); RA = getIntent().getStringExtra("appid"); RC = getIntent().getStringExtra("code");
        if (RK != null) { GID = "gsdk"; Log.i(T, "MODE VRAI PROJET " + RP); } else { Log.i(T, "MODE EMULATEUR"); }
        web = new WebView(this);
        web.getSettings().setJavaScriptEnabled(true);
        web.loadDataWithBaseURL("file:///android_asset/", "<html><body><div id='x'>vide</div><script>window.onTour=function(s){document.getElementById('x').textContent=s;document.title=s;};</script></body></html>", "text/html", "utf-8", null);
        setContentView(web);
        if (demarre) return; // l'activité peut être recréée : l'essai ne tourne qu'une fois
        demarre = true;
        new Thread(() -> {
            try { essai(); } catch (Throwable e) { ko++; Log.e(T, "ECHEC: exception " + e); }
            Log.i(T, ko == 0 ? "ESSAI SDK OK" : "ESSAI SDK ECHEC " + ko);
        }).start();
    }

    FirebaseFirestore fs(String nom, String code) {
        FirebaseOptions o = RK != null ? new FirebaseOptions.Builder().setProjectId(RP).setApiKey(RK).setApplicationId(RA).build() : new FirebaseOptions.Builder().setProjectId("demo-akiletour").setApiKey("fake-key").setApplicationId("1:1:android:abc").build();
        FirebaseApp app = FirebaseApp.initializeApp(this, o, nom);
        if (RK == null) FirebaseAuth.getInstance(app).useEmulator("10.0.2.2", 19099);
        FirebaseFirestore f = FirebaseFirestore.getInstance(app);
        if (RK == null) f.useEmulator("10.0.2.2", 18080);
        return f;
    }

    static <X> X wait(com.google.android.gms.tasks.Task<X> t) throws Exception { return Tasks.await(t, 20, TimeUnit.SECONDS); }
    static Map<String, Object> m(Object... kv) { Map<String, Object> r = new HashMap<>(); for (int i = 0; i < kv.length; i += 2) r.put((String) kv[i], kv[i + 1]); return r; }

    void essai() throws Exception {
        // Données locales de l'appli : doivent rester intactes, octet pour octet.
        SharedPreferences loc = getSharedPreferences("locale", Context.MODE_PRIVATE);
        String locale = "{\"roues\":[{\"nom\":\"Vaisselle\",\"options\":[\"A\",\"B\"],\"tours\":12}]}";
        loc.edit().putString("donnees", locale).commit();

        FirebaseFirestore fa = fs("A", "a"), fb = fs("B", "b");
        String ua = wait(FirebaseAuth.getInstance(FirebaseApp.getInstance("A")).signInAnonymously()).getUser().getUid();
        String ub = wait(FirebaseAuth.getInstance(FirebaseApp.getInstance("B")).signInAnonymously()).getUser().getUid();
        ok("deux utilisateurs anonymes via le SDK Auth", !ua.equals(ub), "");

        Timestamp future = new Timestamp(new Date(System.currentTimeMillis() + 3 * 86400000L));
        DocumentReference g = fa.collection("groupes").document(GID);
        WriteBatch w = fa.batch();
        w.set(fa.collection("installation").document("amorce"), m("code", RK != null ? RC : "REMPLACER_PAR_LE_CODE_D_INSTALLATION"));
        w.set(g, m("nom", "Famille", "organisateur", ua));
        w.set(g.collection("membres").document(ua), m("nom", "Anne", "role", "organisateur", "code", "-"));
        wait(w.commit());
        ok("A crée le groupe et son organisateur (règles appliquées)", true, "");
        wait(g.collection("invitations").document("INV1").set(m("utilise", false, "expire", future, "par", ua)));
        WriteBatch wr = fa.batch();
        wr.set(g.collection("roues").document("r1"), m("nom", "Vaisselle", "proprietaire", ua));
        wr.set(g.collection("roues").document("r1").collection("acces").document(ua), m("ok", true));
        wait(wr.commit());

        DocumentReference gb = fb.collection("groupes").document(GID);
        WriteBatch j = fb.batch();
        j.set(gb.collection("membres").document(ub), m("nom", "Bob", "role", "membre", "code", "INV1"));
        j.update(gb.collection("invitations").document("INV1"), m("utilise", true, "utilisePar", ub));
        wait(j.commit());
        ok("B rejoint avec l'invitation (lot atomique)", true, "");
        wait(g.collection("roues").document("r1").collection("acces").document(ub).set(m("ok", true)));

        // Refus : B ne peut pas se donner accès à une autre roue.
        WriteBatch wr2 = fa.batch();
        wr2.set(g.collection("roues").document("r2"), m("nom", "Courses", "proprietaire", ua));
        wr2.set(g.collection("roues").document("r2").collection("acces").document(ua), m("ok", true));
        wait(wr2.commit());
        try { wait(gb.collection("roues").document("r2").collection("acces").document(ub).set(m("ok", true))); ok("B refusé pour se donner un accès", false, "accepté"); }
        catch (Exception e) {
            Throwable c = e.getCause() != null ? e.getCause() : e;
            ok("B refusé pour se donner un accès (PERMISSION_DENIED)", c instanceof FirebaseFirestoreException && ((FirebaseFirestoreException) c).getCode() == FirebaseFirestoreException.Code.PERMISSION_DENIED, c.toString());
        }

        // En direct : B écoute les tours de la roue 1 et les envoie au WebView.
        final CountDownLatch l1 = new CountDownLatch(1), l2 = new CountDownLatch(1);
        final long[] t0 = new long[2];
        final String[] dernier = new String[1];
        ListenerRegistration reg = gb.collection("roues").document("r1").collection("tours").addSnapshotListener((snap, err) -> {
            if (err != null) { Log.e(T, "ECHEC: écouteur " + err); return; }
            for (com.google.firebase.firestore.DocumentSnapshot d : snap.getDocuments()) {
                String s = "tour " + d.getId() + ": " + d.getString("options");
                dernier[0] = s;
                runOnUiThread(() -> web.evaluateJavascript("window.onTour(" + org.json.JSONObject.quote(s) + ")", null));
                if (d.getId().equals("1")) { t0[0] = System.currentTimeMillis() - t0[0]; l1.countDown(); }
                if (d.getId().equals("2")) { l2.countDown(); }
            }
        });
        Thread.sleep(2000);
        t0[0] = System.currentTimeMillis();
        wait(g.collection("roues").document("r1").collection("tours").document("1").set(m("numero", "1", "options", "Bob fait A", "auteur", ua)));
        ok("B reçoit en direct le tour écrit par A", l1.await(10, TimeUnit.SECONDS), t0[0] + " ms");
        Thread.sleep(1500);
        final String[] titre = new String[1]; final CountDownLatch lt = new CountDownLatch(1);
        runOnUiThread(() -> web.evaluateJavascript("document.title", v -> { titre[0] = v; lt.countDown(); }));
        lt.await(5, TimeUnit.SECONDS);
        ok("le WebView affiche la donnée reçue en direct", titre[0] != null && titre[0].contains("Bob fait A"), String.valueOf(titre[0]));

        // Hors ligne : A écrit sans réseau, la donnée part au retour du réseau.
        wait(fa.disableNetwork());
        com.google.android.gms.tasks.Task<Void> ecr = g.collection("roues").document("r1").collection("tours").document("2").set(m("numero", "2", "options", "Anne fait B", "auteur", ua));
        Thread.sleep(3000);
        ok("hors ligne : B ne voit pas encore le tour 2", l2.getCount() == 1, "");
        wait(fa.enableNetwork());
        ok("réseau revenu : le tour 2 écrit hors ligne arrive chez B", l2.await(15, TimeUnit.SECONDS), "");
        wait(ecr);
        // Conflit hors ligne : B écrit le tour 3 sans réseau, A l'écrit en ligne avant le retour de B.
        wait(fb.disableNetwork());
        com.google.android.gms.tasks.Task<Void> ecrB = gb.collection("roues").document("r1").collection("tours").document("3").set(m("numero", "3", "options", "Bob hors ligne", "auteur", ub));
        wait(g.collection("roues").document("r1").collection("tours").document("3").set(m("numero", "3", "options", "Anne en ligne", "auteur", ua)));
        wait(fb.enableNetwork());
        boolean refus = false;
        try { wait(ecrB); } catch (Exception e) {
            Throwable c = e.getCause() != null ? e.getCause() : e;
            refus = c instanceof FirebaseFirestoreException && ((FirebaseFirestoreException) c).getCode() == FirebaseFirestoreException.Code.PERMISSION_DENIED;
        }
        ok("conflit : l'écriture hors ligne de B sur le tour 3 déjà accepté est refusée (PERMISSION_DENIED)", refus, "");
        com.google.firebase.firestore.DocumentSnapshot d3 = wait(gb.collection("roues").document("r1").collection("tours").document("3").get(com.google.firebase.firestore.Source.SERVER));
        ok("conflit : B relit le résultat accepté (Anne en ligne)", "Anne en ligne".equals(d3.getString("options")), String.valueOf(d3.getString("options")));
        reg.remove();

        ok("données locales de l'appli inchangées après la synchro", locale.equals(loc.getString("donnees", "")), "");
    }
}
