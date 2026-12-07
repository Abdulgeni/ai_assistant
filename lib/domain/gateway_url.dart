/// Checks and tidies a gateway address typed by the user.
///
/// Returns the normalized address (`scheme://host[:port]`, no trailing slash),
/// or null when the text is not acceptable. Only https is accepted unless
/// [allowCleartext] is true (debug builds, for a gateway on the local
/// network). Paths, queries, fragments and credentials are refused: the app
/// adds its own paths.
String? normalizeGatewayUrl(String input, {required bool allowCleartext}) {
  final String text = input.trim();
  if (text.isEmpty || text.length > 2048) return null;
  final Uri? uri = Uri.tryParse(text);
  if (uri == null || !uri.hasScheme || uri.host.isEmpty) return null;
  final String scheme = uri.scheme.toLowerCase();
  final bool schemeOk = scheme == 'https' || (allowCleartext && scheme == 'http');
  if (!schemeOk) return null;
  if (uri.userInfo.isNotEmpty || uri.hasQuery || uri.hasFragment) return null;
  if (uri.path.isNotEmpty && uri.path != '/') return null;
  final String host = uri.host.contains(':') ? '[${uri.host}]' : uri.host;
  final String authority = uri.hasPort ? '$host:${uri.port}' : host;
  return '$scheme://$authority';
}
