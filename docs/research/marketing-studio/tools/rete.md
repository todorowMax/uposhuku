# Rete.js

Срез: `2aae19950180dc12725306f06c0440f64473bd21`. Корень распространяется по [MIT](https://github.com/retejs/rete/blob/2aae19950180dc12725306f06c0440f64473bd21/LICENSE), с сохранением copyright и лицензии.

[Ядро NodeEditor](https://github.com/retejs/rete/blob/2aae19950180dc12725306f06c0440f64473bd21/src/editor.ts) хранит и изменяет узлы и соединения, выдаёт события; также содержит scope и classic preset. [README](https://github.com/retejs/rete/blob/2aae19950180dc12725306f06c0440f64473bd21/README.md) описывает экосистему визуализации и dataflow/control flow, но **дополнительные renderer и engine plugins находятся вне этого клона**: их реализация, совместимость и лицензии здесь не исследованы. Сам корень не доказывает наличие надёжного хранения и фонового исполнения.

Для маркетинга нужен собственный scheduler/runtime, состояние, разрешения, подключение API, ожидания, утверждения и retries с дедупликацией публикаций. SwiftUI может разместить JavaScript-редактор в WKWebView, Tauri — в своей webview; мост и интеграцию надо построить отдельно. Native SwiftUI, фактическое поведение плагинов, accessibility и надёжность не проверялись.
