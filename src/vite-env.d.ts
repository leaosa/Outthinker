/// <reference types="vite/client" />
declare module "tesseract.js-core/*.js" {
  const factory: import("./ocr/engine").CoreFactory;
  export default factory;
}
