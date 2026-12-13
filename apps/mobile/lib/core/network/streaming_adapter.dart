// The web build streams with `fetch`; every other platform keeps dio's own adapter.
export 'streaming_adapter_io.dart' if (dart.library.js_interop) 'streaming_adapter_web.dart';
