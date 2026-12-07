package ch.ge.edg.sonar.gitlab.audit.testing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class FakeHttpServerTest {

  private static HttpResponse<String> get(String url) throws Exception {
    HttpRequest req =
        HttpRequest.newBuilder(URI.create(url)).header("Authorization", "Bearer t").build();
    return HttpClient.newHttpClient().send(req, HttpResponse.BodyHandlers.ofString());
  }

  @Test
  void servesRoutesRecordsRequestsAnd404sTheRest() throws Exception {
    try (FakeHttpServer server = new FakeHttpServer()) {
      server.json("/api/x", "{\"a\":1}");
      server.onPrefix("/api/p/", r -> FakeHttpServer.Response.json("\"" + r.param("q") + "\""));

      assertThat(get(server.url() + "/api/x?k=v").body()).isEqualTo("{\"a\":1}");
      assertThat(get(server.url() + "/api/p/z?q=a%20b").body()).isEqualTo("\"a b\"");
      assertThat(get(server.url() + "/nope").statusCode()).isEqualTo(404);

      assertThat(server.requests()).hasSize(3);
      FakeHttpServer.Request first = server.requests("/api/x").getFirst();
      assertThat(first.param("k")).isEqualTo("v");
      assertThat(first.header("Authorization")).isEqualTo("Bearer t");
    }
  }

  /**
   * A client may send the body of a POST after its head. A server that answers and closes before
   * having read it resets the connection, and the client can lose the response (verify-windows).
   */
  @Test
  void answersAPostOnlyOnceItHasReadTheWholeBody() throws Exception {
    byte[] body = "{\"query\":\"é\"}".getBytes(StandardCharsets.UTF_8);
    String head = "POST /api/graphql HTTP/1.1\r\nContent-Length: " + body.length + "\r\n\r\n";
    try (FakeHttpServer server = new FakeHttpServer();
        Socket client =
            new Socket(InetAddress.getLoopbackAddress(), URI.create(server.url()).getPort())) {
      server.json("/api/graphql", "{}");
      OutputStream out = client.getOutputStream();
      InputStream in = client.getInputStream();

      out.write(head.getBytes(StandardCharsets.US_ASCII));
      client.setSoTimeout(300);
      assertThatThrownBy(in::read).isInstanceOf(SocketTimeoutException.class);

      out.write(body);
      client.setSoTimeout(10_000);
      assertThat(new String(in.readAllBytes(), StandardCharsets.UTF_8))
          .startsWith("HTTP/1.1 200")
          .endsWith("{}");
    }
  }
}
