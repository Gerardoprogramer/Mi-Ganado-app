// Esquema de IndexedDB. Nunca cambiar una versión ya publicada:
// para cambiar la estructura, subir DB_VERSION y agregar una migración nueva.
export const DB_NAME="mi-ganado";
export const DB_VERSION=1;

/** Crea o migra las tablas. `oldVersion` es 0 en una instalación nueva. */
export function upgrade(d:IDBDatabase,oldVersion:number){
  if(oldVersion<1){
    d.createObjectStore("animals",{keyPath:"id"});
    d.createObjectStore("photos",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("full",{keyPath:"id"});
    d.createObjectStore("events",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("reminders",{keyPath:"id"}).createIndex("animalId","animalId");
    d.createObjectStore("meta",{keyPath:"k"});
  }
}
