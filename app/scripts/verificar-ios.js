// Correr ANTES de cada Archive de iOS:  node scripts/verificar-ios.js
//
// Revisa que todos los módulos nativos que usa la app estén dentro del
// proyecto de iOS. Si falta uno, la app compila igual pero se cae al abrir y
// queda trabada en la pantalla del logo (pasó en la 1.0.19, build 25, con
// expo-print). Si este chequeo falla: cd ios && pod install, y volver a correrlo.
const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const pkg = require(path.join(raiz, "package.json"));
const lockPath = path.join(raiz, "ios", "Podfile.lock");
if (!fs.existsSync(lockPath)) {
  console.error("No existe ios/Podfile.lock. Corré: cd ios && pod install");
  process.exit(1);
}
const lock = fs.readFileSync(lockPath, "utf8");
const faltan = [];

for (const dep of Object.keys(pkg.dependencies || {})) {
  const dir = path.join(raiz, "node_modules", dep);
  if (!fs.existsSync(dir)) {
    faltan.push(`${dep}: no está instalado en node_modules`);
    continue;
  }
  const specs = [dir, path.join(dir, "ios")]
    .filter((d) => fs.existsSync(d))
    .flatMap((d) => fs.readdirSync(d).filter((f) => f.endsWith(".podspec")));
  for (const spec of specs) {
    const pod = spec.replace(".podspec", "");
    if (!lock.includes(`  - ${pod} (`) && !lock.includes(`  - ${pod}/`)) {
      faltan.push(`${dep}: falta el pod ${pod} en ios/Podfile.lock`);
    }
  }
}

if (faltan.length) {
  console.error("NO ARCHIVAR. Faltan módulos nativos en el proyecto de iOS:\n");
  faltan.forEach((f) => console.error("  - " + f));
  console.error("\nArreglo: cd ios && LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8 pod install");
  process.exit(1);
}
console.log(`OK: los módulos nativos de iOS están completos. Se puede archivar.`);
