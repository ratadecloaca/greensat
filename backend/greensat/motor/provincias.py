"""Provincias de España (código INE del SIGPAC) con un punto interior de referencia.

El punto sirve para localizar el contorno de la provincia en Earth Engine (FAO GAUL). En las
provincias costeras se usa un punto de interior, no la capital, para no caer en el mar.
"""

PROVINCIAS: dict[int, tuple[str, float, float]] = {
    1: ("Álava", -2.67, 42.85), 2: ("Albacete", -1.86, 38.99), 3: ("Alicante", -0.60, 38.40),
    4: ("Almería", -2.46, 37.00), 5: ("Ávila", -4.70, 40.66), 6: ("Badajoz", -6.97, 38.88),
    7: ("Illes Balears", 2.90, 39.60), 8: ("Barcelona", 1.95, 41.60), 9: ("Burgos", -3.70, 42.34),
    10: ("Cáceres", -6.37, 39.47), 11: ("Cádiz", -6.00, 36.70), 12: ("Castellón", -0.20, 40.10),
    13: ("Ciudad Real", -3.93, 38.99), 14: ("Córdoba", -4.78, 37.89), 15: ("A Coruña", -8.54, 42.88),
    16: ("Cuenca", -2.13, 40.07), 17: ("Girona", 2.82, 41.98), 18: ("Granada", -3.60, 37.18),
    19: ("Guadalajara", -3.17, 40.63), 20: ("Gipuzkoa", -2.08, 43.13), 21: ("Huelva", -6.80, 37.40),
    22: ("Huesca", -0.41, 42.14), 23: ("Jaén", -3.79, 37.78), 24: ("León", -5.57, 42.60),
    25: ("Lleida", 0.62, 41.62), 26: ("La Rioja", -2.45, 42.47), 27: ("Lugo", -7.56, 43.01),
    28: ("Madrid", -3.70, 40.42), 29: ("Málaga", -4.56, 37.02), 30: ("Murcia", -1.13, 37.99),
    31: ("Navarra", -1.64, 42.81), 32: ("Ourense", -7.86, 42.34), 33: ("Asturias", -5.85, 43.36),
    34: ("Palencia", -4.53, 42.01), 35: ("Las Palmas", -15.55, 27.95), 36: ("Pontevedra", -8.55, 42.45),
    37: ("Salamanca", -5.66, 40.97), 38: ("Santa Cruz de Tenerife", -16.32, 28.49),
    39: ("Cantabria", -4.05, 43.30), 40: ("Segovia", -4.12, 40.95), 41: ("Sevilla", -5.98, 37.39),
    42: ("Soria", -2.47, 41.76), 43: ("Tarragona", 1.11, 41.16), 44: ("Teruel", -1.11, 40.34),
    45: ("Toledo", -4.02, 39.86), 46: ("Valencia", -0.50, 39.50), 47: ("Valladolid", -4.72, 41.65),
    48: ("Bizkaia", -2.85, 43.22), 49: ("Zamora", -5.75, 41.50), 50: ("Zaragoza", -0.88, 41.65),
}


def nombre(codigo: int) -> str:
    return PROVINCIAS.get(codigo, (f"Provincia {codigo}", 0, 0))[0]
