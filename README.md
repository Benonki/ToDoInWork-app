# To Do In Work App

A ToDo app built with JavaScript and React that helps to manage our daily tasks in work, powered by an Express.js backend using Node.js with PostgreSQl as database.

## 📝 Requirements

- <a href="https://nodejs.org/en" target="_blank">Node.js</a> installed on your computer.

## ⚙️ Setup
1. Clone the repository:
   ```bash
   git clone https://github.com/Benonki/ToDoInWork-app.git
   ```
2. Enter into `Frontend`:
    ```bash
    cd Frontend
     ```
3. Install dependencies:
   ```bash
   npm i
   ```
    - In case of any `high` vulnerabilities:
       ```bash
       npm audit fix
        ```
4. Enter into `Backend`:
   ```bash
   cd Backend
    ```
5. Install Server dependencies:
   ```bash
   npm i
   ```
6. Create `.env` file in `Backend`. Example values can be found in `.env.example`.
7. Run database:
### - PostgreSQL Version
1. Install  <a href="https://www.postgresql.org/download/" target="_blank"> PostgreSQL </a> on your PC.
2. Open console in project and type:
   ```bash
    npx prisma migrate deploy
    ```
   ```bash
   npx prisma generate
   ```
## 🚀 Running the App
1. Configure your Database connection in `.env` file inside `Backend`.
2. Open console nr 1 and get into selected `Backend`:
    ```bash
   cd BackendPostgreSQL
    ```
3. Start Server (in console nr 1):
   ```bash
   npm run dev
   ```
4. Open console nr 2 and get into `/Frontend`:
   ```bash
   cd Frontend
   ```
5. Start App (in console nr 2):
   ```bash
   npm run dev
   ```
7. You can open App on http://localhost:5173/ on your PC.

## 🖼️ Showcase

<div align="center">
  <img src="https://github.com/Benonki/Portfolio/blob/main/StronaGlowna/sc/ToDo.png" alt="Preview of My Project">
</div>
