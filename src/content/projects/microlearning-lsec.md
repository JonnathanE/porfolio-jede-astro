---
title: "Microlearning LSEC"
summary: "Plataforma web para aprender Lengua de Señas Ecuatoriana con microlearning. Nació como tesis en 2021 y en 2026 la modernicé: seguridad, TypeScript, tests y Docker."
date: 2021-09-01
tag: "Tesis"
category: "Full Stack"
role: "Desarrollo full stack y modernización"
tech:
  ["react", "typescript", "tailwind", "nodejs", "express", "mongodb", "docker"]
images:
  - "../../assets/images/projects/microlearning-lsec/01.webp"
  - "../../assets/images/projects/microlearning-lsec/02.webp"
  - "../../assets/images/projects/microlearning-lsec/03.webp"
repoUrl: "https://github.com/JonnathanE/microlearning-LSEC"
---

Microlearning LSEC es una aplicación web para enseñar Lengua de Señas Ecuatoriana (LSEC) en dosis cortas, al estilo de las apps de idiomas. La desarrollé entre 2021 y 2022 como trabajo de titulación de Ingeniería en Sistemas en la Universidad Nacional de Loja.

Cuatro años después volví al código. Create React App estaba deprecado, las dependencias tenían cuatro años de atraso, la API no arrancaba en las versiones actuales de Node y, mirándola con más experiencia, tenía huecos de seguridad serios. En lugar de reescribirla desde cero, la modernicé por fases sin perder funcionalidad, con los tests como red de seguridad.

El proyecto vive en dos repositorios: el [frontend](https://github.com/JonnathanE/microlearning-LSEC) y la [API](https://github.com/JonnathanE/api-microlearning-LSEC). La versión original de la tesis se conserva intacta en el tag `v-tesis` de cada uno.

## Características

- **Para estudiantes:** módulos con lecciones, cápsulas de aprendizaje con la imagen y el GIF de cada seña, práctica con tarjetas de preguntas y un gráfico de progreso
- **Para administradores:** panel para crear y editar módulos, lecciones, cápsulas y tarjetas, subir imágenes y GIFs, y ver los usuarios registrados con sus roles
- Registro e inicio de sesión con JWT, con accesos separados para estudiantes y administradores
- Imágenes y GIFs almacenados en Cloudinary
- API REST documentada con OpenAPI, generada desde los esquemas de validación

## Arquitectura

```mermaid
flowchart LR
    student([Estudiante]) --> spa
    admin([Administrador]) --> spa
    spa["SPA React 19<br/>Vite · TanStack Query"] -->|"REST + JWT"| api["API Express 5<br/>Node 26 · TypeScript"]
    api -->|Mongoose| db[("MongoDB 8")]
    api -->|"imágenes y GIFs"| cdn["Cloudinary"]
```

La **API** está organizada en capas: `routes → controllers → services → models`, con validación de zod en cada endpoint, un middleware central de errores con errores tipados y la configuración validada al arrancar. El **frontend** es una SPA en React 19 con TypeScript estricto, React Router, TanStack Query, Tailwind CSS 4 y formularios con react-hook-form y zod.

### Modelo de contenido

El contenido se organiza en una jerarquía simple: cada módulo agrupa lecciones, y cada lección tiene cápsulas de aprendizaje para estudiar y tarjetas para practicar.

```mermaid
erDiagram
    MODULE ||--o{ LESSON : agrupa
    LESSON ||--o{ MICROLEARNING : "cápsulas"
    LESSON ||--o{ CARD : "práctica"
    USER ||--o| LEARN : progreso
    LEARN }o--o{ LESSON : completadas
    LEARN }o--o{ MICROLEARNING : vistas
```

Cada cápsula lleva una imagen y un GIF con la seña, y cada tarjeta una pregunta con su respuesta correcta y una incorrecta. El progreso del estudiante se guarda como las lecciones y cápsulas que ya completó.

## La modernización

### Punto de partida

|                     | API                               | Frontend                                                      |
| ------------------- | --------------------------------- | ------------------------------------------------------------- |
| Versión de la tesis | 2.2.1 (agosto de 2022)            | 3.1.4 (noviembre de 2022)                                     |
| Stack               | Express 4, Mongoose 5, JavaScript | React 17, Create React App, Tailwind 3 con `twin.macro` y MUI |
| Tests               | 45 de 73 pasaban                  | 33 de 52 pasaban                                              |
| Estado              | No arrancaba en Node 26           | No funcionaba contra la API modernizada                       |

### Un plan por fases

Antes de tocar código escribí un plan de modernización para cada repositorio, con objetivos, el orden de las fases y el porqué de ese orden. Cada fase se trabajó en su propia rama con git-flow y se integró solo con los tests en verde.

```mermaid
flowchart TB
    subgraph api["API · v3.0.0"]
        a0["0 · Línea base<br/>qué tests pasan hoy"] --> a1["1 · pnpm y Docker"]
        a1 --> a2["2 · Dependencias<br/>para Node 26"]
        a2 --> a3["3 · Seguridad, bugs<br/>y arquitectura"]
        a3 --> a4["4 · TypeScript"]
    end
    subgraph web["Frontend · v4.0.0"]
        f0["0 · Línea base"] --> f1["1 · pnpm y limpieza"]
        f1 --> f2["2 · Vite y Vitest"]
        f2 --> f3["3 · Docker"]
        f3 --> f4["4 · Contrato 3.0"]
        f4 --> f5["5 · Librerías"]
        f5 --> f6["6 · TypeScript"]
        f6 --> f7["7 · Calidad y release"]
    end
    a4 -->|"CHANGELOG del contrato"| f4
```

El orden importaba. La **línea base** iba primero para poder distinguir una regresión de un fallo que ya existía. Las **dependencias** iban antes de la lógica de negocio, porque Mongoose 9 obligaba a reescribir casi todos los controladores de todas formas. Y **TypeScript** iba al final, porque es más fácil tipar código que ya está limpio: migrar antes habría sido tipar los bugs.

## Retos

### Huecos de seguridad heredados

Revisar la API con ojos nuevos fue lo más revelador. Algunos de los problemas que encontré y corregí:

- **Escalada de privilegios.** `signup` aceptaba el campo `roles`: cualquiera podía registrarse como administrador. Ahora todo registro es `student`, y los roles solo los cambia un administrador desde un endpoint propio, nunca sobre sí mismo.
- **Contraseñas y sesión.** Las contraseñas pasaron a argon2id con un mínimo de 8 caracteres, y nunca salen en una respuesta. El secreto del JWT se valida al arrancar (al menos 32 caracteres) y el algoritmo queda fijado en HS256.
- **Enumeración de usuarios.** El inicio de sesión respondía distinto ante un correo desconocido y una contraseña errónea. Ahora responde igual.
- **Inyección de operadores de MongoDB.** La validación con zod impide enviar objetos como `{ "$ne": null }` en las credenciales.
- **Subidas de archivos.** Se aceptaba cualquier tipo de archivo, y el middleware de subidas corría antes de la autenticación, así que un anónimo podía escribir en el disco del servidor. Ahora solo se aceptan imágenes con límite de tamaño, y el middleware se monta después de autenticar.
- **Superficie abierta.** CORS aceptaba cualquier origen; ahora hay una lista blanca, `helmet` y rate limiting en las rutas de autenticación.

### Integridad de los datos

Eliminar un módulo o una lección con contenido dejaba documentos huérfanos. Ahora la API responde `409` si todavía tienen contenido, eliminar una lección o una cápsula limpia sus referencias en el progreso, y eliminar o reemplazar un archivo también lo borra de Cloudinary. Si una subida o el guardado fallan a mitad, se borran los archivos que ya se habían subido.

### Romper el contrato de forma ordenada

Arreglar la API cambió su contrato: códigos HTTP correctos (`201`, `204`, `404`, `409`, `413`), un formato único de error `{ error, code, details? }` y endpoints que desaparecieron. Por eso fue una versión mayor, la 3.0.0, y cada cambio quedó en un `CHANGELOG` con tres columnas: cómo era antes, cómo es ahora y qué tiene que ajustar el frontend. Ese documento fue la lista de tareas de la fase 4 del frontend.

En el frontend, además, la sesión vivía repartida: el cliente HTTP leía el token una sola vez al cargar y cuatro pantallas repetían el manejo del `401`. Ahora un solo módulo lee y guarda la sesión, y un interceptor la cierra ante un `401`. Cuando llegue el refresh token, solo cambiará ese módulo.

### Tests E2E que no dependan de servicios externos

Los 6 specs de Cypress de la tesis ya no coincidían con la interfaz y necesitaban crear administradores con `signup`, algo que ahora está prohibido. La solución fue un **modo test** en la API:

```mermaid
flowchart LR
    cy["Cypress 16<br/>58 specs"] --> build["Build de producción<br/>pnpm preview"]
    build --> api["API con NODE_ENV=test"]
    cy -->|"crea los datos de prueba"| testing["/api/testing<br/>reset · admin"]
    testing --> api
    api --> db[("Base lsec_test")]
    api -.->|"sin red"| fake["Cloudinary simulado<br/>imagen de marcador"]
```

Con `NODE_ENV=test`, la API usa una base de datos aparte, expone rutas para reiniciar los datos y crear un administrador, y las subidas devuelven una imagen de marcador sin llegar a Cloudinary. Esas rutas no existen en ningún otro entorno, y la imagen de producción fija `NODE_ENV=production`. Así los tests no necesitan credenciales ni red, y corren en el CI contra la rama `develop` de la API.

Un detalle que costó encontrar: contra el servidor de desarrollo de Vite, el navegador dejaba de cargar páginas tras unos diez tests en el mismo spec, por la cantidad de módulos que sirve en desarrollo. Los E2E se corren contra el build de producción.

### Fallos silenciosos al actualizar

Actualizar dependencias de cuatro años trajo sorpresas que no daban un error claro:

- Con Jest, el driver de MongoDB 7 enviaba metadatos de cliente vacíos sin avisar, porque carga un módulo con `import()` dinámico, y MongoDB rechazaba la conexión. Fue una de las razones para pasar a **Vitest**, que no tiene el problema.
- Express 5 deja `req.body` en `undefined` si ningún parser lo procesa, y eso rompía controladores que asumían un objeto.
- `jsonwebtoken` 8 usaba `SlowBuffer`, eliminado en Node 25: la app ni siquiera arrancaba.

### La respuesta correcta siempre primero

En la práctica, la respuesta correcta aparecía siempre en el primer lugar. Como solución inmediata, el frontend mezcla las opciones con Fisher-Yates una vez por tarjeta. Pero el problema de fondo sigue: la API envía cuál es la respuesta correcta al navegador, donde cualquiera puede verla. Corregir en el servidor quedó planificado para la siguiente etapa.

## Resultados

|                             | Antes                        | Después                                                         |
| --------------------------- | ---------------------------- | --------------------------------------------------------------- |
| Tests de la API             | 45 de 73                     | 110 de 110 (73 adaptados y 37 nuevos de seguridad e integridad) |
| Tests del frontend (Vitest) | 33 de 52                     | 72 de 72                                                        |
| E2E (Cypress)               | 6 specs desactualizados      | 58 de 58                                                        |
| Bundle inicial del frontend | 1.533 kB (403 kB comprimido) | 458 kB (143 kB comprimido)                                      |
| Imagen Docker de la API     | 308 MB                       | 281 MB                                                          |
| Lenguaje                    | JavaScript                   | TypeScript estricto en ambos repositorios                       |

El bundle bajó gracias a cargar todas las páginas bajo demanda, salvo la landing, lo que además sacó del bundle inicial las animaciones de Lottie y Chart.js. El CI de GitHub Actions corre lint con Biome, tipos, build, tests unitarios y E2E en cada push, y `pnpm audit` no reporta vulnerabilidades.

## Lo que aprendí

- **Modernizar es medir primero.** Sin la línea base no habría sabido qué tests fallaban desde antes y cuáles rompía yo.
- **El orden de las fases es una decisión de arquitectura.** Actualizar antes de refactorizar y tipar al final evitó hacer el mismo trabajo dos veces.
- **Un contrato que cambia necesita documentación pensada para quien lo consume.** El CHANGELOG con la columna "qué ajustar en el frontend" convirtió una migración difícil en una lista de tareas.
- **Leer mi propio código de hace cuatro años** fue la mejor revisión de seguridad que pude hacer: casi todos los huecos venían de confiar en lo que enviaba el cliente.

## Próximos pasos

Para la API ya hay un plan de evolución:

- Organizar el código en módulos por dominio, con capas dentro de cada uno.
- Versionar la API en `/api/v1`, con refresh tokens rotados guardados como hash y enviados en cookies `httpOnly`.
- Corregir las respuestas en el servidor y registrar cada intento, con tarjetas de más de dos opciones y un orden definido para el contenido.
- Gamificación: XP, niveles y rachas, siempre calculados en el servidor a partir de eventos auditables.
- Volver a desplegarla: hoy no hay un ambiente publicado.
