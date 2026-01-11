const express = require("express");
const app = express();
const PORT = 9000;
app.use(express.static("public"));
app.listen(PORT, "0.0.0.0", () => {
  console.log("CSOD HOST RUNNING ON:", PORT);
});
