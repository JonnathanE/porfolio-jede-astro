---
title: "Squirl Expense Tracker"
summary: "Aplicación full stack para gestionar finanzas personales: cuentas, categorías, transacciones y transferencias con comisión."
date: 2026-05-01
tag: "Personal"
category: "Full Stack"
role: "Diseño, arquitectura y desarrollo"
tech: ["go", "react", "typescript", "postgresql", "tailwind", "docker"]
images:
  - "../../assets/images/projects/squirl-expense-tracker/01.webp"
repoUrl: "https://github.com/JonnathanE/expense_tracker"
---

Squirl nació de dos necesidades a la vez: quería llevar el control real de mis gastos, repartidos entre varias cuentas y con comisiones de por medio, y buscaba un proyecto con un dominio de verdad para aprender Go. Una app de finanzas personales era una buena excusa: parece un CRUD, pero tiene reglas que obligan a pensar en consistencia de datos, seguridad y diseño de la API.

Lo construí en unas cuatro semanas, de mayo de 2026. Está en desarrollo y todavía no lo he desplegado.

## Características

- Registro de ingresos y gastos con categorías personalizables (ícono y color)
- Varias cuentas con su propio saldo y moneda; al registrarte se crea una cuenta por defecto
- Transferencias entre cuentas, con comisión opcional que se registra como un gasto real
- Cuentas que se pueden excluir de las estadísticas, por ejemplo ahorros o inversiones
- Dashboard con ingresos, gastos, desglose por categoría y gráfico de balance acumulado por día
- Registro con activación por email, inicio de sesión con JWT y recuperación de contraseña
- Interfaz en español e inglés, con modo claro y oscuro
- API REST documentada con Swagger, que solo se expone si se habilita por configuración

## Arquitectura

Es un monorepo con dos aplicaciones independientes que se comunican por REST.

```mermaid
flowchart LR
    user([Usuario]) --> spa["SPA React 19<br/>TanStack Router + Query"]
    spa -->|"REST + JWT"| api["API Go<br/>chi"]
    api -->|"pgx pool"| db[("PostgreSQL 17")]
    api -->|"activación y recuperación"| resend["Resend<br/>email"]
```

### Backend

El backend en Go sigue una estructura por capas, sin frameworks pesados: **chi** para el enrutamiento y los middlewares, **pgx** para hablar directo con PostgreSQL y **golang-jwt** para los tokens. Cada capa tiene una responsabilidad clara.

```mermaid
flowchart TB
    router["Router chi<br/>Logger · Recoverer · RequestID · CORS"] --> auth["Middleware Auth<br/>valida JWT y guarda el userID en el contexto"]
    auth --> handlers["Handlers<br/>decodifican la petición y responden JSON"]
    handlers --> services["Services<br/>reglas de negocio y SQL"]
    services --> pool[("pgxpool")]
```

Los servicios se crean en `main.go` y se inyectan en los handlers por constructor, sin contenedor de dependencias. Es explícito y fácil de seguir.

### Frontend

El frontend es una SPA en React 19 con TypeScript y Vite:

- **TanStack Router** con rutas basadas en archivos; las rutas privadas cuelgan de un layout `_authenticated` que redirige al login si no hay sesión.
- **TanStack Query** para el estado del servidor (cuentas, transacciones, resúmenes) y **Zustand** para el estado del cliente (sesión y filtros).
- **react-hook-form + zod** para los formularios, **shadcn/ui** y Tailwind CSS para la interfaz, y **Recharts** para las gráficas.
- **i18next** para los idiomas, también para los mensajes de error de la API.

### Modelo de datos

```mermaid
erDiagram
    USERS ||--o{ ACCOUNTS : tiene
    USERS ||--o{ CATEGORIES : define
    USERS ||--o{ TRANSACTIONS : registra
    ACCOUNTS ||--o{ TRANSACTIONS : "afecta el saldo"
    CATEGORIES ||--o{ TRANSACTIONS : clasifica
    ACCOUNTS ||--o{ TRANSFERS : "origen y destino"
    TRANSFERS |o--o| TRANSACTIONS : "comisión"
    USERS ||--o{ REFRESH_TOKENS : "sesiones"
```

Todas las tablas usan UUID como clave primaria y montos `NUMERIC(12, 2)`. La base de datos protege las reglas que no deberían depender del código: montos positivos, tipos limitados a `income` y `expense`, y una transferencia nunca puede tener la misma cuenta como origen y destino. El esquema se versiona en migraciones SQL que Docker Compose aplica al crear el contenedor.

## Decisiones técnicas

- **pgx y SQL a mano en lugar de un ORM.** Los resúmenes necesitan `LEFT JOIN`, `UNION ALL` y agregaciones con filtros. Escribir el SQL me dio control total sobre las consultas y me obligó a entender bien PostgreSQL.
- **Saldo guardado en la cuenta.** En lugar de recalcular el saldo sumando todas las transacciones cada vez, cada cuenta guarda su saldo y se ajusta con cada movimiento. Las lecturas son baratas, a cambio de que cada escritura tiene que mantenerlo correcto (más sobre esto abajo).
- **La comisión es una transacción real.** Al transferir con comisión se crea un gasto en la cuenta origen, enlazado con `fee_transaction_id`. Así la comisión aparece en el historial y en las estadísticas como cualquier otro gasto.
- **Errores como códigos, no como mensajes.** La API responde siempre `{ "error": "insufficient_balance" }` con un código estable. El frontend traduce ese código con i18n y, si no lo reconoce, usa un mensaje genérico según la operación. El backend no sabe nada de idiomas.
- **Access token corto y refresh token con rotación.** El access token dura 5 minutos; el refresh token, 30 días, y se reemplaza por uno nuevo en cada uso. Cerrar sesión revoca todos los refresh tokens del usuario.
- **Swagger detrás de una variable de entorno.** La documentación se genera con swag desde los comentarios de los handlers, pero la ruta `/swagger` solo existe si `SWAGGER_ENABLED=true`.

## Retos

### Transferencias con comisión

Una transferencia toca tres cosas: el saldo de la cuenta origen (monto más comisión), el de la cuenta destino y, si hay comisión, una transacción de gasto. Todo tiene que ocurrir o nada, así que la creación corre dentro de una transacción de base de datos.

```mermaid
sequenceDiagram
    participant H as Handler
    participant S as TransferService
    participant DB as PostgreSQL
    H->>S: Create(origen, destino, monto, comisión)
    S->>DB: ¿Ambas cuentas son del usuario? ¿Hay saldo?
    S->>DB: BEGIN
    S->>DB: INSERT transacción de gasto (comisión)
    S->>DB: INSERT transferencia con fee_transaction_id
    S->>DB: UPDATE saldo origen − (monto + comisión)
    S->>DB: UPDATE saldo destino + monto
    S->>DB: COMMIT
    S-->>H: Transferencia creada
```

Lo difícil llegó al **eliminar**. Como la comisión es una transacción normal, el usuario puede borrarla o editarla por su cuenta, y eso ya ajusta el saldo. Si después borra la transferencia, revertir "monto más comisión" descontaría la comisión dos veces. La solución fue revisar si la transacción de comisión todavía existe: si existe, se borra y se revierte todo; si no, solo se revierte el monto. Y si el usuario edita el monto de la comisión, el valor se sincroniza en la transferencia.

### Renovar la sesión sin interrumpir al usuario

Con un access token de 5 minutos, que expire en medio del uso es lo normal. Un interceptor de axios detecta el `401`, pide un token nuevo con el refresh token y repite la petición original sin que el usuario lo note.

El problema aparece cuando el dashboard lanza varias peticiones a la vez y todas reciben `401`. Si cada una intentara renovar, la primera rotaría el refresh token y las demás fallarían con un token ya invalidado. La solución fue una cola: solo la primera petición renueva, las demás esperan y se reintentan con el token nuevo.

```mermaid
sequenceDiagram
    participant A as Petición A
    participant B as Petición B
    participant I as Interceptor
    participant API as API
    A->>API: GET /summary
    B->>API: GET /accounts
    API-->>I: 401 (A)
    API-->>I: 401 (B)
    I->>API: POST /auth/refresh (solo una vez)
    Note over I: B queda en la cola
    API-->>I: access token + refresh token nuevos
    I->>API: Reintenta A
    I->>API: Reintenta B desde la cola
```

Si la renovación falla, se cierra la sesión y se redirige al login.

### Estadísticas que respetan las cuentas excluidas

Una cuenta de ahorros o de inversión no debería inflar los ingresos ni los gastos del mes. Cada cuenta tiene la marca `exclude_from_stats`, y las consultas de resumen filtran esas cuentas sin perder las transacciones que no tienen cuenta asignada. El desglose por categoría además une, con `UNION ALL`, las transacciones sin categoría para que el total cuadre. El balance acumulado por día se calcula en SQL agrupando por fecha y se acumula en Go.

## Qué mejoraría

Revisar el código con calma me dejó una lista clara de deuda técnica. La documento porque explica qué haría distinto en un sistema que maneja dinero real.

- **Atomicidad en las transacciones normales.** Crear, editar o borrar una transacción escribe la fila y después ajusta el saldo de la cuenta en una operación aparte, y el error de ese ajuste se ignora. Si falla a mitad, el saldo queda desfasado. Todo debería ir en una sola transacción de base de datos, como ya hacen las transferencias.
- **Condición de carrera en las transferencias.** El saldo suficiente se valida antes del `BEGIN`. Dos transferencias simultáneas podrían pasar la validación y dejar la cuenta en negativo. La corrección es leer el saldo dentro de la transacción con `SELECT … FOR UPDATE`, o delegar la regla a un `CHECK (balance >= 0)`. Dentro de la transacción tampoco se revisan los errores de los `UPDATE`.
- **Dinero como `float64`.** La base de datos guarda `NUMERIC(12, 2)`, pero en Go los montos viajan como `float64`, que no representa bien los decimales. Usaría enteros en centavos o un tipo decimal de punta a punta.
- **Refresh tokens más seguros.** Hoy se guardan en texto plano en la base de datos y en `localStorage` en el navegador. Guardaría solo su hash, los enviaría en una cookie `httpOnly` y detectaría la reutilización de un token rotado para revocar toda la sesión.
- **Tokens con un solo propósito.** La recuperación de contraseña reutiliza las columnas del token de activación. Separarlos, o crear una tabla de tokens con un tipo, evita que un token sirva para algo que no debía.
- **Migraciones y pruebas.** Las migraciones solo se aplican la primera vez que se crea el volumen de Docker; una herramienta como goose o golang-migrate permitiría evolucionar el esquema. Y la lógica de saldos y transferencias es justo la que más necesita pruebas de integración contra una base de datos real.

## Próximos pasos

- Corregir la deuda técnica anterior, empezando por la atomicidad de los saldos.
- Presupuestos por categoría y mes: la tabla `budgets` ya existe en el esquema, pero falta la API y la interfaz.
- Desplegar el backend con Docker y el frontend como sitio estático.
