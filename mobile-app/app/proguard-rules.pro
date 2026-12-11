# The native part of ONNX Runtime looks up these classes, their fields and constructors by name.
-keep class ai.onnxruntime.** { *; }

# Readable line numbers if the app ever fails. The names are not a secret.
-dontobfuscate
-keepattributes SourceFile,LineNumberTable
