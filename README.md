# Git en movimiento

Un simulador visual para entender, de una vez por todas, qué le pasa al historial cuando hacés `merge`, `rebase`, `squash`, `reset`, `revert`, `cherry-pick` o un `push --force`.

![Captura del simulador](docs/captura.png)

> Demo en vivo: **[git-en-movimiento.vercel.app](https://git-en-movimiento.vercel.app)**

## Por qué lo hice

Llevo tiempo usando Git todos los días y, aun así, había comandos que ejecutaba "de memoria" sin tener del todo claro qué pasaba por debajo. ¿Por qué después de un rebase me pide force push? ¿Qué diferencia real hay entre los tres botones de merge de un Pull Request? ¿Qué se pierde con `reset --hard` y qué se puede recuperar?

Las explicaciones que encontraba eran texto o diagramas estáticos. Lo que me faltaba era **ver el grafo moverse**: los punteros deslizándose, los commits nuevos apareciendo con otro SHA, los viejos quedando huérfanos. Así que lo construí.

## Qué podés hacer

- **Ver 16 escenarios paso a paso**, cada uno con su comando, la salida real que mostraría la terminal y una explicación de lo que acaba de pasar.
- **Predecir antes de ver.** En los pasos clave, el simulador te pregunta qué va a pasar. Tu respuesta ejecuta el comando y el grafo muestra si acertaste; si no, te explica por qué esa opción no era. Podés saltar cualquier pregunta.
- **Seguir una ruta de aprendizaje** en tres niveles (básico, intermedio y avanzado, acumulativos), con progreso guardado en tu navegador. Distingue lo que solo **viste** de lo que **practicaste**: un escenario cuenta como practicado cuando acertaste todas sus predicciones. El botón "Siguiente" te lleva de un escenario al próximo sin tener que buscar nada.
- **Compartir un enlace directo** a un escenario o a un paso puntual: `#force` abre Force push y `#force/3` lo abre en el paso 3. Sirve para responder una duda en el chat del equipo con "mirá esto".
- **Comparar estrategias** en una tabla: qué reescribe historia, qué requiere force push, qué es seguro en ramas compartidas.
- **Leer pros, contras y cuándo usar** cada operación, escritos desde la práctica y no desde la documentación oficial.

| Nivel | Escenarios |
|---|---|
| Básico | Commit, staging y ramas, Merge fast-forward, Merge sin rebase, `git pull`, Revert, PR: Create a merge commit |
| Intermedio | Merge con rebase, `git pull --rebase`, Squash merge, PR: Squash and merge, PR: Rebase and merge, Cherry-pick |
| Avanzado | Rebase + `--no-ff`, Reset (soft, mixed, hard), Force push, `--force-with-lease` |

Los dos escenarios de force push usan a propósito el mismo caso: una compañera (Ana) pushea un commit mientras vos rebaseás. Con `--force` ese commit desaparece de GitHub sin aviso; con `--force-with-lease` el push se rechaza y nada se pierde. Verlo lado a lado explica mejor que cualquier párrafo por qué conviene el segundo.

## Cómo funciona

No hay Git real corriendo. Escribí un **mini-Git en memoria** que modela solo lo necesario para explicar el grafo: commits con sus padres, ramas locales, ramas remotas, lo último que tu repo "vio" del remoto (lo que usa `--force-with-lease`) y un área de trabajo simplificada.

```mermaid
flowchart LR
    Q["questions.js<br/>predicciones"] --> D
    A["scenarios.js<br/>datos: setup + pasos"] --> B["engine.js<br/>mini-Git en memoria"]
    B --> C["build()<br/>una foto por paso"]
    C --> D["app.js<br/>render SVG + terminal"]
    C --> F["describe.js<br/>el grafo en texto"]
    F --> D
    D --> E(("Usuario"))
    E -- "Siguiente / Anterior" --> D
    T["tests con node:test"] -. verifican .-> B
    T -. verifican .-> A
    T -. verifican .-> Q
```

1. Cada escenario declara un estado inicial y una lista de pasos (comando, operación y explicación).
2. `build()` ejecuta el escenario completo **una sola vez** y guarda una foto inmutable del estado después de cada paso.
3. La UI solo dibuja fotos. Avanzar o retroceder es elegir otra foto, no "deshacer" operaciones. Por eso ir para atrás nunca falla ni deja estados raros.
4. El SVG se actualiza por claves (cada commit y cada rama tienen su elemento). Así las ramas se deslizan animadas en lugar de redibujarse de golpe.

### Estructura

```
├── index.html          # estructura de la página
├── css/styles.css      # tema claro/oscuro con variables CSS
├── js/
│   ├── engine.js       # mini-Git: commit, merge, rebase, push, fetch, reset...
│   ├── describe.js     # el grafo en texto, para lectores de pantalla
│   ├── scenarios.js    # los 16 escenarios, la ruta, los niveles y los enlaces
│   ├── questions.js    # preguntas de predicción y qué cuenta como practicado
│   └── app.js          # render, controles, navegación, progreso y configuración
├── test/               # tests del motor, de cada escenario y contra Git real
├── vercel.json         # headers de seguridad (CSP) y caché
└── .github/workflows/  # CI que corre los tests en cada push
```

## Decisiones que tomé

**Sin framework ni build.** Es HTML, CSS y JavaScript plano. Para una herramienta estática de este tamaño, React o un bundler sumaban dependencias y un paso de build sin aportar nada. Se abre con doble clic y se despliega en cualquier hosting estático.

**Sin dependencias, ni siquiera para testear.** Los tests usan `node:test`, que viene con Node. `npm install` no es necesario.

**Motor separado de la UI.** `engine.js` y `scenarios.js` funcionan tanto en el navegador como en Node. Eso permite testear la lógica de Git sin abrir un navegador, y garantiza que cada escenario sea coherente: ninguna rama apunta a un commit inexistente y ningún commit tiene padres fantasma.

**Configuración en un solo lugar.** Las medidas del grafo, el tiempo de autoplay y el prefijo de almacenamiento están en el objeto `CONFIG` al inicio de `app.js`.

**Seguridad aunque sea un sitio estático.** No hay scripts ni estilos inline, así que la Content Security Policy de `vercel.json` puede ser estricta (`script-src 'self'`). El único recurso externo es Google Fonts, con fuentes de sistema como respaldo.

**Datos ficticios a propósito.** Lo que parece hardcodeado (`github.com:equipo/app.git`, "Ana", los mensajes de commit) es contenido de la simulación, no configuración real.

**El grafo también se puede leer.** Un SVG animado no le dice nada a un lector de pantalla. `describe.js` traduce cada foto a texto: dónde está HEAD, a qué apunta cada rama y los padres de cada commit. En pantallas chicas, el grafo se desplaza solo hasta lo que cambió en el paso.

**Grafo, controles y explicación en la misma pantalla.** El grafo muestra qué cambió y el texto explica por qué: si hay que desplazarse para ir de uno al otro, la relación se pierde. En escritorio van lado a lado. En el teléfono, los controles quedan fijos abajo y la página sube sola cuando la explicación no entra.

**Preguntar antes, no después.** Mirar una animación es cómodo, pero es fácil creer que se entendió. Por eso la pregunta va antes del paso, cuando todavía hay que jugarse por una respuesta. Cada opción incorrecta es un malentendido frecuente ("el rebase mueve los commits", "`reflog` recupera todo") y tiene su propia explicación.

**La URL guarda dónde estás.** Cambiar de escenario suma una entrada al historial, así que "atrás" funciona; cambiar de paso solo actualiza el enlace. Un enlace mal escrito se ignora y abre la ruta normal.

**El contenido se contrasta con Git de verdad.** El motor es una simulación, así que puede enseñar algo que Git ya no hace. `test/git-real.test.js` ejecuta el Git instalado en repos descartables y verifica las afirmaciones más frágiles, como que `git pull` se detiene ante ramas divergentes si no configuraste nada.

## Qué dejé afuera (por ahora)

- **Conflictos de merge.** Mostrarlos bien implica simular contenido de archivos, no solo el grafo. Es otro proyecto.
- **`rebase -i`, `stash`, `bisect`.** Son buenos candidatos para una segunda tanda de escenarios.
- **Un Git real por debajo** (por ejemplo con isomorphic-git). Daría fidelidad total, pero sumaría peso y complejidad para un objetivo que es pedagógico.
- **Progreso sincronizado entre dispositivos.** Se guarda en `localStorage`, así que cada navegador lleva su propio avance. Para una herramienta sin cuentas, me pareció el trade-off correcto.

## Correrlo localmente

Abrí `index.html` en el navegador. Eso es todo.

Si preferís levantarlo con un servidor local:

```bash
npm start          # sirve el proyecto en http://localhost:3000
```

## Tests

```bash
npm test
```

Cubren las operaciones del motor (fast-forward, merge de tres vías, rebase, squash, cherry-pick, reset, revert, push rechazado, force y force-with-lease) y ejecutan los 16 escenarios completos verificando la integridad del grafo en cada paso. Cada respuesta correcta de las preguntas se compara con lo que hace el motor en ese paso, y las más delicadas también con Git real. También comprueban que cada paso tenga un enlace que vuelve al mismo lugar. Los tests contra Git real necesitan Git 2.33 o superior; si no lo encuentran, se omiten. Corren automáticamente en GitHub Actions con cada push y cada Pull Request.

## Deploy en Vercel

1. Importá el repo desde Vercel.
2. Framework preset: **Other**. Sin build command; el directorio de salida es la raíz.
3. Deploy. Los headers de seguridad se aplican solos desde `vercel.json`.

## Licencia

MIT. Usalo, adaptalo para tu equipo o tus clases, y si le agregás escenarios, me encantaría verlos.
