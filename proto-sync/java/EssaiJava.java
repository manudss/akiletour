package app.akiletour.synctest;

import java.util.concurrent.*;
import java.util.*;

public class EssaiJava {
    public static void main(String[] a) throws Exception { System.exit(run("http://127.0.0.1:19099", "http://127.0.0.1:18080") ? 0 : 1); }
    static int ok = 0, ko = 0;
    static void p(String l) { System.out.println(l); try { Class.forName("android.util.Log").getMethod("i", String.class, String.class).invoke(null, "AKISYNC", l); } catch (Throwable x) { } }
    static void t(String nom, boolean c, String d) { if (c) { ok++; p("ok: " + nom); } else { ko++; p("ECHEC: " + nom + " " + d); } }
    public static boolean run(String authHost, String fsHost) throws Exception {
        ok = 0; ko = 0;
        String P = "demo-akiletour";
        String AUTH = authHost, FS = fsHost + "/v1/projects/" + P + "/databases/(default)/documents";
        // Préparation par le rôle propriétaire de l'émulateur (équivalent de la console) : amorce, groupe, organisateur, invitations, roue, accès.
        SyncClient org = new SyncClient(AUTH, FS, P); org.signUpAnonymous();
        String[] r;
        r = SyncClient.call("POST", FS + ":commit", "owner", "{\"writes\":[{\"update\":{\"name\":\"projects/" + P + "/databases/(default)/documents/groupes/g1\",\"fields\":{\"nom\":{\"stringValue\":\"F\"},\"organisateur\":{\"stringValue\":\"" + org.uid + "\"},\"code\":{\"stringValue\":\"x\"}}}},"
            + "{\"update\":{\"name\":\"projects/" + P + "/databases/(default)/documents/groupes/g1/membres/" + org.uid + "\",\"fields\":{\"nom\":{\"stringValue\":\"O\"},\"role\":{\"stringValue\":\"organisateur\"},\"code\":{\"stringValue\":\"-\"}}}},"
            + "{\"update\":{\"name\":\"projects/" + P + "/databases/(default)/documents/groupes/g1/invitations/J1\",\"fields\":{\"utilise\":{\"booleanValue\":false},\"expire\":{\"timestampValue\":\"2099-01-01T00:00:00Z\"}}}},"
            + "{\"update\":{\"name\":\"projects/" + P + "/databases/(default)/documents/groupes/g1/roues/r1\",\"fields\":{\"nom\":{\"stringValue\":\"V\"}}}}]}");
        t("préparation (rôle propriétaire de l'émulateur)", r[0].equals("200"), r[1]);

        SyncClient b = new SyncClient(AUTH, FS, P), c = new SyncClient(AUTH, FS, P); b.signUpAnonymous(); c.signUpAnonymous();
        t("inscription anonyme par HttpURLConnection", b.uid != null && c.uid != null, "");
        // invitation en parallèle
        ExecutorService ex = Executors.newFixedThreadPool(2);
        Future<Integer> fb = ex.submit(() -> b.join("g1", "J1", "Bob")), fc = ex.submit(() -> c.join("g1", "J1", "Chloé"));
        int sb = fb.get(), sc = fc.get();
        t("invitation en parallèle : un seul succès", (sb == 200) != (sc == 200), sb + " " + sc);
        SyncClient gagnant = sb == 200 ? b : c;
        t("membre sans accès : roue refusée", gagnant.get("groupes/g1/roues/r1") == 403, "");
        r = SyncClient.call("POST", FS + ":commit", "owner", "{\"writes\":[{\"update\":{\"name\":\"projects/" + P + "/databases/(default)/documents/groupes/g1/roues/r1/acces/" + gagnant.uid + "\",\"fields\":{\"ok\":{\"booleanValue\":true}}}}]}");
        t("accès donné : roue lisible", gagnant.get("groupes/g1/roues/r1") == 200, "");
        // tours
        SyncClient d = new SyncClient(AUTH, FS, P); d.signUpAnonymous();
        String f1 = "{\"numero\":{\"integerValue\":\"5\"},\"options\":{\"stringValue\":\"A\"},\"auteur\":{\"stringValue\":\"" + gagnant.uid + "\"}}";
        int s1 = gagnant.createOnce("groupes/g1/roues/r1/tours/5", f1);
        t("création d'un tour : 200", s1 == 200, "" + s1);
        int s2 = gagnant.createOnce("groupes/g1/roues/r1/tours/5", f1);
        t("deuxième création du même tour : 409 (déjà existant)", s2 == 409, "" + s2);
        int n = gagnant.toursApres("g1", "r1", 4);
        t("rafraîchissement : 1 tour reçu après le n°4", n == 1, "" + n);
        n = gagnant.toursApres("g1", "r1", 5);
        t("rafraîchissement sans nouveauté : 0 tour (requête vide)", n == 0, "" + n);
        ex.shutdown();
        p(ok + " ok, " + ko + " échec");
        p(ko == 0 ? "ESSAI JAVA OK" : "ESSAI JAVA : ECHEC");
        return ko == 0;
    }
}
