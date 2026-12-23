import re
from typing import Dict, Any, List

def sanitize_mermaid_id(text: str) -> str:
    """
    Sanitize text to be used as Mermaid node ID
    """
    # Remove special characters and replace with underscores
    sanitized = re.sub(r'[^a-zA-Z0-9_]', '_', text)
    # Remove consecutive underscores
    sanitized = re.sub(r'_+', '_', sanitized)
    # Remove leading/trailing underscores
    sanitized = sanitized.strip('_')
    # Ensure it starts with a letter
    if sanitized and not sanitized[0].isalpha():
        sanitized = 'node_' + sanitized
    
    return sanitized or 'unknown'

def format_file_size(size_bytes: int) -> str:
    """
    Format file size in human readable format
    """
    if size_bytes == 0:
        return "0B"
    
    size_names = ["B", "KB", "MB", "GB"]
    i = 0
    while size_bytes >= 1024 and i < len(size_names) - 1:
        size_bytes /= 1024.0
        i += 1
    
    return f"{size_bytes:.1f}{size_names[i]}"

def extract_package_name(import_statement: str) -> str:
    """
    Extract the main package name from an import statement
    """
    # Remove common prefixes
    if import_statement.startswith('./') or import_statement.startswith('../'):
        return '[Relative Import]'
    
    # Get the first part of the import
    parts = import_statement.split('.')
    if parts:
        return parts[0]
    
    return import_statement

def categorize_dependency(dependency: str, internal_files: List[str]) -> str:
    """
    Categorize a dependency as internal, external, or stdlib
    """
    # Check if it's an internal dependency
    for file_path in internal_files:
        if dependency in file_path or file_path.startswith(dependency):
            return 'internal'
    
    # Common standard library modules (Python)
    stdlib_modules = {
        'os', 'sys', 'json', 'datetime', 'collections', 'itertools',
        'functools', 'pathlib', 're', 'math', 'random', 'time',
        'urllib', 'http', 'logging', 'typing', 'dataclasses',
        'asyncio', 'concurrent', 'threading', 'multiprocessing'
    }
    
    if dependency in stdlib_modules:
        return 'stdlib'
    
    return 'external'

def get_language_color(language: str) -> str:
    """
    Get color code for different programming languages
    """
    colors = {
        'Python': '#3776ab',
        'JavaScript': '#f7df1e',
        'TypeScript': '#3178c6',
        'Java': '#ed8b00',
        'C++': '#00599c',
        'C#': '#239120',
        'Go': '#00add8',
        'Rust': '#000000',
        'PHP': '#777bb4',
        'Ruby': '#cc342d',
        'Swift': '#fa7343',
        'Kotlin': '#7f52ff',
        'HTML': '#e34f26',
        'CSS': '#1572b6',
        'JSON': '#000000',
        'YAML': '#cb171e'
    }
    
    return colors.get(language, '#666666')  # Default gray
