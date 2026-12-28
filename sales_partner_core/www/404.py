"""Bulunamayan sayfa. Logo oturumdaki kişinin projesine göre değişir, bu yüzden sayfa saklanmaz."""

no_cache = 1


def get_context(context):
    context.http_status_code = 404
