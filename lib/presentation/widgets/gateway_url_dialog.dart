import 'dart:async';

import 'package:ai_assistant/core/localization/l10n.dart';
import 'package:ai_assistant/presentation/providers/core_providers.dart';
import 'package:ai_assistant/presentation/providers/gateway_url_providers.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Lets the user choose which gateway server the app talks to. The choice is
/// saved on the device and applies to the next message.
Future<void> showGatewayUrlDialog(BuildContext context) {
  return showDialog<void>(
    context: context,
    builder: (BuildContext context) => const _GatewayUrlDialog(),
  );
}

class _GatewayUrlDialog extends ConsumerStatefulWidget {
  const _GatewayUrlDialog();

  @override
  ConsumerState<_GatewayUrlDialog> createState() => _GatewayUrlDialogState();
}

class _GatewayUrlDialogState extends ConsumerState<_GatewayUrlDialog> {
  late final TextEditingController _controller;
  bool _invalid = false;

  @override
  void initState() {
    super.initState();
    _controller = TextEditingController(
      text: ref.read(appConfigProvider).gatewayBaseUrl,
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _save() {
    final bool saved = ref
        .read(gatewayUrlProvider.notifier)
        .save(_controller.text);
    if (saved) {
      Navigator.of(context).pop();
    } else {
      setState(() => _invalid = true);
    }
  }

  void _reset() {
    ref.read(gatewayUrlProvider.notifier).reset();
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final AppLocalizations l10n = context.l10n;
    return AlertDialog(
      scrollable: true,
      title: Text(l10n.gatewayAddressTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Text(l10n.gatewayAddressHelp),
          const SizedBox(height: 16),
          TextField(
            controller: _controller,
            autofocus: true,
            autocorrect: false,
            enableSuggestions: false,
            keyboardType: TextInputType.url,
            textDirection: TextDirection.ltr,
            onChanged: (String _) {
              if (_invalid) setState(() => _invalid = false);
            },
            onSubmitted: (String _) => _save(),
            decoration: InputDecoration(
              labelText: l10n.gatewayAddressLabel,
              hintText: 'https://gateway.example.com',
              errorText: _invalid ? l10n.gatewayAddressInvalid : null,
              errorMaxLines: 3,
            ),
          ),
        ],
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.gatewayAddressCancel),
        ),
        TextButton(
          onPressed: _reset,
          child: Text(l10n.gatewayAddressReset),
        ),
        FilledButton(
          onPressed: _save,
          child: Text(l10n.gatewayAddressSave),
        ),
      ],
    );
  }
}

/// Starts [showGatewayUrlDialog] without awaiting it (for button callbacks).
void openGatewayUrlDialog(BuildContext context) =>
    unawaited(showGatewayUrlDialog(context));
