// globalSetup de Vitest: corre en el proceso principal antes de crear los workers, que heredan TZ
// al arrancar. Así todas las pruebas ven la hora de Costa Rica (UTC−6, sin horario de verano) aunque
// la máquina esté en otra zona: el CI corre en UTC, y ahí una fecha UTC mezclada con una local
// (toISOString().slice(0, 10) contra today()) se ve igual de noche que en un celular de aquí.
// Ponerlo en tests/setup.ts llegaría tarde: ese archivo corre dentro del worker, ya arrancado.
// tests/zona-horaria.test.ts falla si no se aplicó.
export default function zonaHoraria() {
  process.env.TZ = "America/Costa_Rica";
}
