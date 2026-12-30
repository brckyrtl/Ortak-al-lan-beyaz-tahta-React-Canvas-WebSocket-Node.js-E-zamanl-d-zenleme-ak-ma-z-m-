import { createBoardServer } from "./tahta.js";

const { http } = createBoardServer();

http.listen(3001, "127.0.0.1", () => {
  console.log("Beyaz tahta sunucusu çalışıyor: http://127.0.0.1:3001");
});
