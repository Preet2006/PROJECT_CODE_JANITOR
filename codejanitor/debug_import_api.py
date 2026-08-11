import importlib,traceback
try:
    importlib.import_module('api')
    print('import OK')
except Exception:
    traceback.print_exc()
