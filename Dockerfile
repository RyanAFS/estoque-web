# Mesmo app do XAMPP, empacotado em container (PHP + Apache).
# Os dados do estoque ficam no IndexedDB do navegador do aparelho (offline).
FROM php:8.3-apache

RUN a2enmod headers \
    && sed -i 's/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf

COPY . /var/www/html/

EXPOSE 80
