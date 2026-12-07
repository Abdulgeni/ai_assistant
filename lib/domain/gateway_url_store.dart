/// Where the user's chosen gateway address is kept. Null means "use the
/// address the app was built with".
abstract interface class GatewayUrlStore {
  String? get url;

  void setUrl(String? url);
}

/// Keeps the address in memory only. The default in tests.
final class InMemoryGatewayUrlStore implements GatewayUrlStore {
  InMemoryGatewayUrlStore([this.url]);

  @override
  String? url;

  @override
  void setUrl(String? url) => this.url = url;
}
