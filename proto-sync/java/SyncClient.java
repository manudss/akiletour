package app.akiletour.synctest;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.regex.*;

/** Prototype : client REST Firestore/Auth avec HttpURLConnection seulement (comme disponible sur Android). */
public class SyncClient {
    final String authBase, fsBase, project;
    String uid, token;

    SyncClient(String authBase, String fsBase, String project) { this.authBase = authBase; this.fsBase = fsBase; this.project = project; }

    static String[] call(String method, String url, String bearer, String body) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(5000); c.setReadTimeout(10000);
        if (bearer != null) c.setRequestProperty("Authorization", "Bearer " + bearer);
        if (body != null) { c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
            try (OutputStream o = c.getOutputStream()) { o.write(body.getBytes(StandardCharsets.UTF_8)); } }
        int s = c.getResponseCode();
        InputStream in = s >= 400 ? c.getErrorStream() : c.getInputStream();
        String txt = in == null ? "" : lire(in);
        return new String[] { String.valueOf(s), txt };
    }

    static String lire(InputStream in) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[4096]; int n;
        while ((n = in.read(b)) > 0) o.write(b, 0, n);
        return new String(o.toByteArray(), StandardCharsets.UTF_8);
    }

    static String field(String json, String name) { Matcher m = Pattern.compile("\"" + name + "\"\\s*:\\s*\"([^\"]*)\"").matcher(json); return m.find() ? m.group(1) : null; }

    void signUpAnonymous() throws IOException {
        String[] r = call("POST", authBase + "/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake", null, "{\"returnSecureToken\":true}");
        uid = field(r[1], "localId"); token = field(r[1], "idToken");
        if (uid == null || token == null) throw new IOException("inscription anonyme refusée : " + r[0]);
    }

    String doc(String path) { return "projects/" + project + "/databases/(default)/documents/" + path; }

    /** Crée un document seulement s'il n'existe pas. Renvoie le statut HTTP (200 = créé, 409 = existe déjà, 403 = refusé). */
    int createOnce(String path, String fieldsJson) throws IOException {
        String body = "{\"writes\":[{\"update\":{\"name\":\"" + doc(path) + "\",\"fields\":" + fieldsJson + "},\"currentDocument\":{\"exists\":false}}]}";
        return Integer.parseInt(call("POST", fsBase + ":commit", token, body)[0]);
    }

    /** Inscription atomique : crée le membre et marque l'invitation, dans un seul commit. */
    int join(String groupe, String code, String nom) throws IOException {
        String membre = "{\"update\":{\"name\":\"" + doc("groupes/" + groupe + "/membres/" + uid) + "\",\"fields\":{\"nom\":{\"stringValue\":\"" + nom + "\"},\"role\":{\"stringValue\":\"membre\"},\"code\":{\"stringValue\":\"" + code + "\"}}},\"currentDocument\":{\"exists\":false}}";
        String inv = "{\"update\":{\"name\":\"" + doc("groupes/" + groupe + "/invitations/" + code) + "\",\"fields\":{\"utilise\":{\"booleanValue\":true},\"utilisePar\":{\"stringValue\":\"" + uid + "\"}}},\"updateMask\":{\"fieldPaths\":[\"utilise\",\"utilisePar\"]},\"currentDocument\":{\"exists\":true}}";
        return Integer.parseInt(call("POST", fsBase + ":commit", token, "{\"writes\":[" + membre + "," + inv + "]}")[0]);
    }

    /** Rafraîchissement : un appel, tours dont le numéro dépasse "apres". Renvoie le nombre de tours reçus. */
    int toursApres(String groupe, String roue, int apres) throws IOException {
        String q = "{\"structuredQuery\":{\"from\":[{\"collectionId\":\"tours\"}],\"where\":{\"fieldFilter\":{\"field\":{\"fieldPath\":\"numero\"},\"op\":\"GREATER_THAN\",\"value\":{\"integerValue\":\"" + apres + "\"}}}}}";
        String[] r = call("POST", fsBase + "/groupes/" + groupe + "/roues/" + roue + ":runQuery", token, q);
        if (!r[0].equals("200")) return -Integer.parseInt(r[0]);
        Matcher m = Pattern.compile("\"document\"").matcher(r[1]); int n = 0; while (m.find()) n++; return n;
    }

    int get(String path) throws IOException { return Integer.parseInt(call("GET", fsBase + "/" + path, token, null)[0]); }
}
